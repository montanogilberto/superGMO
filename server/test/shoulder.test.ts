import { describe, expect, it } from 'vitest';
import { DT, GRENADE, GameState, MOVE, PlayerState, TICK_RATE, decodeInput, encodeInput, levelOf, weaponFor, type Fx, type GameMode, type PlayerInput } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';
import { Bot } from './bot.ts';
import { connect, post, until } from './harness.ts';

const JUNGLE = levelOf({ world: 'jungle', level: 5 }); // its crates and enemy health are what these tests measure
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }
function setup(mode: GameMode = 'shoulder', players = 1) {
  const state = new GameState({ mode });
  const events: Fx[] = [];
  const sim = new GameSim(state, JUNGLE, (e) => events.push(e), rng(7));
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  state.phase = 'playing';
  sim.start();
  const p = state.players.get('p0')!;
  let seq = 0;
  /** Runs `ticks` steps with the same input held. */
  const hold = (ticks: number, o: Partial<PlayerInput> = {}) => {
    for (let i = 0; i < ticks; i++) { sim.pushInput('p0', encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: 0, pitch: 0, ...o })); state.tick++; sim.tick(); }
  };
  const shots = () => events.filter((e) => e.t === 'shot' && e.owner === 0).length;
  return { state, sim, events, p, hold, shots };
}
const rifle = weaponFor('shoulder', 'rifle');

describe('shoulder mode', () => {
  it('sprints forwards only, and not while firing', () => {
    const speed = (o: Partial<PlayerInput>) => { const { p, hold } = setup(); p.x = 5; hold(6, o); return Math.abs(p.x - 5) / (6 * DT); };
    expect(speed({ mx: 1 })).toBeCloseTo(MOVE.shoulder.walk, 3);
    expect(speed({ mx: 1, sprint: true })).toBeCloseTo(MOVE.shoulder.sprint, 3);
    expect(speed({ mx: -1, sprint: true })).toBeCloseTo(MOVE.shoulder.walk, 3);
    expect(speed({ mx: 1, sprint: true, fire: true })).toBeCloseTo(MOVE.shoulder.walk, 3);
  });

  it('empties the magazine, reloads by itself and cannot fire meanwhile', () => {
    const { p, hold, shots } = setup();
    expect(p.mag).toBe(rifle.mag);
    while (p.mag > 0) hold(1, { fire: true });
    expect(shots()).toBe(rifle.mag);
    expect(p.reload).toBeGreaterThan(0);
    hold(Math.floor(rifle.reload * TICK_RATE) - 3, { fire: true });
    expect(shots()).toBe(rifle.mag);
    hold(6);
    expect(p).toMatchObject({ mag: rifle.mag, reload: 0, ammo: -1 });
  });

  it('reloads on request, but not with a full magazine', () => {
    const { p, hold } = setup();
    hold(2, { reload: true });
    expect(p.reload).toBe(0);
    hold(1, { fire: true });
    hold(1, { reload: true });
    expect(p.reload).toBeGreaterThan(0);
  });

  it('a limited weapon spends its reserve and then returns to the rifle', () => {
    const { p, hold, shots, sim } = setup();
    sim.state.pickups.forEach((k) => { if (k.kind === 'spread' && k.x < 40) { p.x = k.x; p.z = k.z; p.y = k.y; } });
    hold(1);
    const w = weaponFor('shoulder', 'spread');
    expect(p).toMatchObject({ weapon: 'spread', mag: w.mag, ammo: w.ammo - w.mag });
    for (let i = 0; i < 2000 && p.weapon === 'spread'; i++) hold(1, { fire: true });
    expect(shots()).toBe(w.ammo * w.pellets);
    expect(p).toMatchObject({ weapon: 'rifle', mag: rifle.mag, ammo: -1 });
  });

  it('hits what the crosshair points at, up or down, with no help', () => {
    const { p, hold, sim, state } = setup();
    p.x = 3; p.z = 0;
    const drone = () => state.enemies.get(key)!;
    const key = sim.spawnEnemy('drone', 9, 0);
    const full = drone().hp;
    hold(1, { fire: true, pitch: 0 });
    hold(4);
    expect(drone().hp).toBe(full);
    const e = drone();
    hold(1, { fire: true, aim: Math.atan2(e.z - p.z, e.x - p.x), pitch: Math.atan2(e.y + 0.4 - 1.15, Math.hypot(e.x - p.x, e.z - p.z) - 0.7) });
    hold(2);
    expect(drone().hp).toBeLessThan(full);
  });

  it('crawls slowly, cannot jump or sprint from the ground, and gets up again', () => {
    const { p, hold } = setup();
    p.x = 5;
    hold(6, { mx: 1, prone: true, sprint: true, crouch: true, jump: true });
    expect(p.x - 5).toBeCloseTo(MOVE.shoulder.prone * 6 * DT, 3);
    expect(p).toMatchObject({ prone: true, crouch: false, y: 0 });
    hold(1);
    expect(p.prone).toBe(false);
  });

  it('gunfire passes over whoever lies down, but shots from above still hit', () => {
    const lost = (y: number, vy: number, o: Partial<PlayerInput>) => {
      const { p, hold, sim } = setup();
      p.x = 5; p.z = 0;
      hold(1, o);
      (sim as unknown as { enemyShot(...a: number[]): void }).enemyShot(11, y, 0, Math.PI, vy, 10, 12);
      hold(30, o);
      return 100 - p.hp;
    };
    expect(lost(0.45, 0, { crouch: true })).toBe(12);
    expect(lost(0.45, 0, { prone: true })).toBe(0);
    expect(lost(1.35, 0, { prone: true })).toBe(0);
    expect(lost(2, -0.3, { prone: true })).toBe(12);
  });

  it('drones aim down at a player on the ground', () => {
    const { p, hold, sim } = setup();
    p.x = 5; p.z = 0;
    sim.spawnEnemy('drone', 12, 0);
    hold(8 * TICK_RATE, { prone: true });
    expect(p.hp).toBeLessThan(100);
  });

  it('fast shots do not go through cover', () => {
    const { p, hold, sim, state, events } = setup();
    p.x = 7; p.z = -3; // the crate at x = 11 is 1 m high; crouched, the muzzle is below its top
    const key = sim.spawnEnemy('generator', 15, -3);
    const full = state.enemies.get(key)!.hp;
    hold(20, { fire: true, crouch: true });
    expect(state.enemies.get(key)!.hp).toBe(full);
    expect(events.some((e) => e.t === 'end' && e.hit === 'wall')).toBe(true);
  });

  it('rejects a bad pitch and limits an extreme one', () => {
    expect(decodeInput([1, 0, 0, 0, 0, NaN])).toBeNull();
    expect(decodeInput([1, 0, 0, 0, 0, 'x'])).toBeNull();
    expect(decodeInput([1, 0, 0, 0, 0, 50])!.pitch).toBeLessThan(Math.PI / 2);
  });

  it('a headshot does more damage than a body shot, only on the head', () => {
    const damage = (aimY: number, side = 0) => {
      const { p, hold, sim, state, events } = setup();
      p.x = 3; p.z = 0;
      const e = state.enemies.get(sim.spawnEnemy('gunner', 9, 0))!;
      const full = e.hp;
      hold(1, { fire: true, aim: Math.atan2(side, 6), pitch: Math.atan2(aimY - 1.15, 5.3) });
      hold(2);
      return { lost: full - e.hp, hit: events.find((x) => x.t === 'hit') };
    };
    expect(damage(1)).toMatchObject({ lost: rifle.damage, hit: { slot: 0, head: false, kill: false } });
    expect(damage(1.55)).toMatchObject({ lost: rifle.damage * 2.5, hit: { head: true } });
    expect(damage(1.55, 0.5)).toMatchObject({ lost: rifle.damage, hit: { head: false } });
    expect(damage(2.4)).toMatchObject({ lost: 0, hit: undefined });
  });

  it('a grenade explodes after its fuse and hurts everyone near, but not the players', () => {
    const { p, hold, sim, state, events } = setup();
    p.x = 3; p.z = 0;
    hold(1, { grenade: true });
    hold(Math.round(GRENADE.fuse * TICK_RATE) - 3);
    expect(events.some((e) => e.t === 'boom')).toBe(false);
    const g = (sim as unknown as { grenades: { x: number; z: number }[] }).grenades[0]!;
    expect(g.x).toBeGreaterThan(p.x + 7);
    const close = [sim.spawnEnemy('grunt', g.x + 1, g.z), sim.spawnEnemy('grunt', g.x - 1, g.z)];
    const far = state.enemies.get(sim.spawnEnemy('grunt', g.x + 9, g.z))!;
    const full = far.hp;
    p.x = g.x;
    hold(4);
    expect(events.filter((e) => e.t === 'boom' && e.id !== undefined)).toHaveLength(1);
    expect(close.some((k) => state.enemies.has(k))).toBe(false);
    expect(far.hp).toBe(full);
    expect(p.hp).toBe(100);
    expect(events.some((e) => e.t === 'hit' && e.kill)).toBe(true);
  });

  it('throws one grenade per press and runs out', () => {
    const { p, hold, events } = setup();
    hold(60, { grenade: true });
    expect(p.grenades).toBe(GRENADE.max - 1);
    for (let i = 0; i < 6; i++) { hold(Math.ceil(GRENADE.cooldown * TICK_RATE)); hold(1, { grenade: true }); }
    expect(p.grenades).toBe(0);
    expect(events.filter((e) => e.t === 'grenade')).toHaveLength(GRENADE.max);
  });

  it('grenades bounce off cover instead of going through it', () => {
    const { p, hold, sim } = setup();
    p.x = 7; p.z = -3; // the crate starts at x = 10
    hold(1, { grenade: true, pitch: -0.45 });
    for (let i = 0; i < 40; i++) {
      hold(1);
      for (const g of (sim as unknown as { grenades: { x: number; y: number }[] }).grenades) expect(g.x > 10 && g.x < 12 && g.y < 1).toBe(false);
    }
  });

  it('gives no advantage in the classic mode', () => {
    const { p, hold, events } = setup('side');
    p.x = 5;
    hold(6, { mx: 1, sprint: true });
    expect(p.x - 5).toBeCloseTo(MOVE.side.walk * 6 * DT, 3);
    hold(2, { fire: true, reload: true, grenade: true, pitch: 1 });
    expect(p.reload).toBe(0);
    expect(events.some((e) => e.t === 'grenade' || e.t === 'hit')).toBe(false);
    expect(events.find((e) => e.t === 'shot')).toMatchObject({ vy: 0 });
  });

  it.each([1, 2])('%i player(s) can finish the level', (n) => {
    const { sim, state, events } = setup('shoulder', n);
    const bots = Array.from({ length: n }, (_, i) => new Bot(`p${i}`));
    let seen = 0;
    while (state.phase === 'playing' && state.tick < 600 * TICK_RATE) {
      const fresh = events.slice(seen);
      seen = events.length;
      bots.forEach((bot, i) => {
        bot.onFx(fresh, state.tick);
        const [seq, mx, mz, bits, aim] = bot.think(state);
        const me = state.players.get(`p${i}`)!;
        let pitch = 0;
        let near = Infinity;
        state.enemies.forEach((e) => {
          const d = Math.hypot(e.x - me.x, e.z - me.z);
          if (aim !== null && Math.abs(Math.atan2(e.z - me.z, e.x - me.x) - aim) < 0.001 && d < near) { near = d; pitch = Math.atan2(e.y + 0.4 - me.y - 1.15, Math.max(0.5, d - 0.7)); }
        });
        sim.pushInput(`p${i}`, [seq, mx, mz, bits, aim ?? 0, pitch]);
      });
      state.tick++;
      sim.tick();
    }
    console.log(`shoulder, ${n} bot(s): ${state.phase} in ${Math.round(state.tick / TICK_RATE)} s`);
    expect(state.phase).toBe('victory');
  });

  it('the room keeps the requested mode, and unknown modes are classic', async () => {
    for (const [mode, want] of [['shoulder', 'shoulder'], ['nope', 'side'], [undefined, 'side']]) {
      const res = await post('/api/rooms', { name: 'A', solo: true, mode });
      const { room } = await connect(res.body);
      await until(() => room.state.phase === 'playing');
      expect(room.state.mode).toBe(want);
      await room.leave();
    }
  });
});
