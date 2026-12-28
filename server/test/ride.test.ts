import { describe, expect, it } from 'vitest';
import { BOOTCAMP, GameState, MOUNT, PLAYER, PlayerState, SHELL, TICK_RATE, WEAPONS, WORLDS, encodeInput, levelOf, type Fx, type GameMode, type PlayerInput } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';

const JUNGLE = levelOf({ world: 'jungle', level: 5 });
function setup(players = 2, mode: GameMode = 'side', level = JUNGLE) {
  const state = new GameState();
  state.mode = mode;
  const events: Fx[] = [];
  const sim = new GameSim(state, level, (e) => events.push(e), () => 0.5);
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  state.phase = 'playing';
  sim.start(1); // where the first pair waits
  let seq = 0;
  const send = (i: number, o: Partial<PlayerInput> = {}) => sim.pushInput(`p${i}`, encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o }));
  /** Runs `ticks` with player `i` doing `o`; the others stand still. */
  const act = (i: number, ticks: number, o: Partial<PlayerInput> = {}) => { for (let k = 0; k < ticks; k++) { state.players.forEach((_, key) => { const n = Number(key.slice(1)); send(n, n === i ? o : {}); }); state.tick++; sim.tick(); } };
  const p = (i: number) => state.players.get(`p${i}`)!;
  const mount = (i: number) => state.mounts.get(String(i))!;
  /** Puts player `i`, with meat, beside T-Rex `m` and presses the button once. */
  const climb = (i: number, m = i, meat = 1) => { Object.assign(p(i), { x: mount(m).x - 1, z: mount(m).z, meat }); act(i, 1, { ride: true }); act(i, 1); };
  return { state, sim, events, act, p, mount, climb };
}

describe('riding the T-Rex', () => {
  it('each place has one per player, wild and free, with enough meat before it', () => {
    expect([...setup(1).state.mounts.keys()]).toEqual(['0', '2']);
    const { state } = setup(2, 'shoulder');
    expect([...state.mounts.values()].map((m) => [m.rider, m.tame, m.hp])).toEqual(Array(4).fill([-1, false, MOUNT.hp]));
    for (const near of [39, 106]) expect(JUNGLE.zones.flatMap((z) => z.pickups).filter((k) => k.kind === 'meat' && k.x < near && k.x > near - 20)).toHaveLength(2);
    expect(BOOTCAMP.mounts).toEqual([]);
  });

  it('lives in every level of the jungle, with room around it, and in no other world', () => {
    for (const { id, levels } of WORLDS) for (const level of levels) {
      if (id !== 'jungle') { expect(level.mounts, level.id).toEqual([]); continue; }
      const { p, climb, mount } = setup(2, 'side', level);
      for (const i of [0, 1]) {
        const { x, y, z } = mount(i);
        expect(y, level.id).toBe(0);
        expect(level.boxes.filter((b) => Math.abs(b.x - x) < b.w / 2 + 2 && Math.abs(b.z - z) < b.d / 2 + 0.8), level.id).toEqual([]);
        climb(i);
        expect(p(i).riding, level.id).toBe(true);
      }
      expect(level.zones[0]!.pickups.filter((k) => k.kind === 'meat'), level.id).toHaveLength(2);
    }
  });

  it('needs meat, which is spent only the first time', () => {
    const { act, p, mount, climb } = setup();
    climb(0, 0, 0);
    expect(p(0).riding).toBe(false);
    act(0, 1, { jump: true }); act(0, 12, { mx: 0.5 }); act(0, 30); // nor by jumping on it
    expect(p(0).riding).toBe(false);
    climb(0);
    expect([p(0).riding, p(0).meat, mount(0).tame]).toEqual([true, 0, true]);
    act(0, 1, { ride: true }); act(0, 40);
    climb(1, 0, 0); // tame: anyone can ride it
    expect(p(1).riding).toBe(true);
  });

  it('each player picks up one piece of meat', () => {
    const { state, act, p } = setup();
    const meat = () => [...state.pickups.values()].filter((k) => k.kind === 'meat' && k.x < 39).length;
    for (const k of [...state.pickups.values()].filter((o) => o.kind === 'meat' && o.x < 39)) { Object.assign(p(0), { x: k.x, y: k.y, z: k.z }); act(0, 2); }
    expect([p(0).meat, meat()]).toEqual([1, 1]);
    const [left] = [...state.pickups.values()].filter((o) => o.kind === 'meat' && o.x < 39);
    Object.assign(p(1), { x: left!.x, y: left!.y, z: left!.z }); act(1, 2);
    expect([p(1).meat, meat()]).toEqual([1, 0]);
  });

  it('climbs on only when close, and it goes where its rider goes, faster than on foot', () => {
    const { act, p, mount, climb, events } = setup();
    act(0, 1, { ride: true });
    expect(p(0).riding).toBe(false);
    act(0, 1);
    climb(0);
    expect(p(0).riding).toBe(true);
    expect(mount(0).rider).toBe(0);
    expect(events).toContainEqual({ t: 'ride', slot: 0, on: true });
    const x = p(0).x;
    act(0, 10, { mx: 1, mz: 0 });
    expect(p(0).x - x).toBeCloseTo((PLAYER.speed * MOUNT.speedFactor * 10) / TICK_RATE, 1);
    expect(mount(0).x).toBeCloseTo(p(0).x, 5);
  });

  it('the meat can be taken from beside its crate, without jumping', () => {
    const { act, p } = setup(1);
    Object.assign(p(0), { x: 28, y: 0, z: 0 });
    act(0, 30, { mx: -1 });
    expect([p(0).y, p(0).meat]).toEqual([0, 1]);
  });

  it('holding the button acts once', () => {
    const { act, p, mount } = setup(1);
    Object.assign(p(0), { x: mount(0).x, z: mount(0).z + 1, meat: 1 });
    act(0, 60, { ride: true });
    expect(p(0).riding).toBe(true);
  });

  it('jumps higher and does not crouch or lie down', () => {
    const { act, p, climb } = setup(1);
    climb(0);
    act(0, 3, { crouch: true, prone: true });
    expect([p(0).crouch, p(0).prone]).toEqual([false, false]);
    let top = 0;
    act(0, 1, { jump: true });
    for (let i = 0; i < 40; i++) { act(0, 1); top = Math.max(top, p(0).y); }
    expect(top).toBeGreaterThan(PLAYER.jumpVelocity ** 2 / (2 * PLAYER.gravity) + 0.5);
    expect(p(0).riding).toBe(true);
  });

  it('gets off to one side, inside the path, and the T-Rex waits there for anyone', () => {
    const { act, p, mount, climb } = setup();
    climb(0);
    p(0).z = -JUNGLE.halfWidth + PLAYER.radius; // against the edge: only one side is free
    act(0, 1, { ride: true });
    act(0, 40);
    expect(p(0).riding).toBe(false);
    expect(p(0).z).toBeGreaterThan(-JUNGLE.halfWidth + PLAYER.radius + 1);
    expect(p(0).y).toBe(0);
    expect(mount(0).rider).toBe(-1);
    climb(1, 0);
    expect(p(1).riding).toBe(true);
  });

  it('nobody takes a T-Rex that has a rider', () => {
    const { p, climb, mount } = setup();
    climb(0);
    climb(1, 0);
    expect(p(1).riding).toBe(false);
    expect(mount(0).rider).toBe(0);
  });

  it('landing on its back climbs on, but jumping beside it does not', () => {
    const { act, p, mount } = setup(1);
    Object.assign(p(0), { x: mount(0).x - 1.8, z: mount(0).z, meat: 1 });
    act(0, 1, { jump: true }); act(0, 40);
    expect(p(0).riding).toBe(false);
    act(0, 1, { jump: true, mx: 0.35 }); act(0, 40, { mx: 0.35 });
    expect(p(0).riding).toBe(true);
  });

  it('getting off in mid-air drops the T-Rex to the ground', () => {
    const { act, p, mount, climb } = setup(1);
    climb(0);
    act(0, 8, { jump: true });
    act(0, 1, { ride: true });
    expect(mount(0).y).toBeGreaterThan(1);
    act(0, 15);
    expect(p(0).riding).toBe(false);
    act(0, 30);
    expect(mount(0).y).toBe(0);
  });

  it('a downed rider falls off, and one who leaves the match frees it', () => {
    const { state, sim, act, p, mount, climb } = setup();
    climb(0);
    sim.spawnEnemy('drone', p(0).x - 5, p(0).z);
    p(0).hp = 1;
    for (let i = 0; i < 300 && p(0).status === 'alive'; i++) act(0, 1);
    expect(p(0).status).toBe('downed');
    expect([p(0).riding, mount(0).rider]).toEqual([false, -1]);
    climb(1);
    state.players.delete('p1');
    sim.removePlayer('p1');
    act(0, 1);
    expect(mount(1).rider).toBe(-1);
  });

  it('has its own life: blows from the ground hurt it, and drones hurt its rider', () => {
    for (const kind of ['grunt', 'drone'] as const) {
      const { sim, act, p, mount, climb } = setup(1);
      climb(0);
      sim.spawnEnemy(kind, p(0).x + 4, p(0).z);
      act(0, 240);
      expect([kind, mount(0).hp < MOUNT.hp, p(0).hp < PLAYER.maxHp]).toEqual([kind, kind === 'grunt', kind === 'drone']);
    }
  });

  it('dies when its life runs out: the rider falls off unhurt, and it is gone for good', () => {
    const { sim, act, p, mount, climb, events, state } = setup(1);
    climb(0);
    mount(0).hp = 1;
    sim.spawnEnemy('grunt', p(0).x + 1, p(0).z);
    for (let i = 0; i < 90 && p(0).riding; i++) act(0, 1);
    expect([p(0).riding, p(0).status, p(0).hp, p(0).invulnerable || p(0).hp === PLAYER.maxHp]).toEqual([false, 'alive', PLAYER.maxHp, true]);
    expect([mount(0).hp, mount(0).rider]).toEqual([0, -1]);
    expect(events.some((e) => e.t === 'mountDown')).toBe(true);
    state.enemies.clear();
    act(0, TICK_RATE);
    climb(0);
    expect(p(0).riding).toBe(false);
    act(0, MOUNT.corpse * TICK_RATE);
    expect(state.mounts.has('0')).toBe(false);
  });

  it('its cannons hit harder than any other weapon, and explode around', () => {
    for (const mode of ['side', 'shoulder'] as const) {
      const { sim, state, act, p, climb, events } = setup(1, mode);
      climb(0);
      const [weapon, ammo, mag] = [p(0).weapon, p(0).ammo, p(0).mag];
      const [x, z] = [p(0).x + 5, p(0).z];
      const hit = state.enemies.get(sim.spawnEnemy('generator', x, z))!;
      const beside = state.enemies.get(sim.spawnEnemy('generator', x, z + 3))!;
      const far = state.enemies.get(sim.spawnEnemy('generator', x, z + 9))!;
      act(0, 1, { fire: true, aim: 0 }); act(0, 10);
      expect(hit.maxHp - hit.hp).toBe(WEAPONS.cannon.damage);
      expect(beside.maxHp - beside.hp).toBeGreaterThanOrEqual(SHELL.edgeDamage);
      expect(far.hp).toBe(far.maxHp);
      expect(events.some((e) => e.t === 'boom')).toBe(true);
      expect([p(0).weapon, p(0).ammo, p(0).mag]).toEqual([weapon, ammo, mag]); // the rider's own is untouched
    }
    for (const [id, w] of Object.entries(WEAPONS)) if (id !== 'cannon') expect(WEAPONS.cannon.damage).toBeGreaterThan(w.damage * w.pellets);
  });

  it('shoots its cannons from the saddle', () => {
    const { act, climb, events, p } = setup(1);
    climb(0);
    act(0, 1, { fire: true, aim: 0 });
    const shot = events.find((e) => e.t === 'shot') as Extract<Fx, { t: 'shot' }>;
    expect(shot.w).toBe('cannon');
    expect(shot.y).toBeCloseTo(p(0).y + MOUNT.muzzle, 1);
  });

  it('a new match puts them back', () => {
    const { sim, state, climb, act, p } = setup(1);
    climb(0);
    act(0, 20, { mx: 1 });
    sim.start();
    expect([p(0).riding, p(0).meat]).toEqual([false, 0]);
    expect([...state.mounts.values()].map((m) => [m.x, m.rider, m.tame])).toEqual([[JUNGLE.mounts[0]!.x, -1, false], [JUNGLE.mounts[2]!.x, -1, false]]);
  });
});
