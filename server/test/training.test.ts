import { describe, expect, it } from 'vitest';
import { BOOTCAMP, GameState, PLAYER, PlayerState, TICK_RATE, encodeInput, playedLevel, type Fx, type GameMode, type PlayerInput } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';
import { connect, post, progressToken, until } from './harness.ts';

function setup(players = 1, mode: GameMode = 'side') {
  const state = new GameState({ mode, training: true, solo: players === 1 });
  const events: Fx[] = [];
  let seed = 7;
  const sim = new GameSim(state, BOOTCAMP, (e) => events.push(e), () => (seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  state.phase = 'playing';
  sim.start();
  let seq = 0;
  const step = (inputs: Partial<PlayerInput>[]) => {
    inputs.forEach((o, i) => sim.pushInput(`p${i}`, encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o })));
    state.tick++;
    sim.tick();
  };
  return { state, sim, events, step, p: (i: number) => state.players.get(`p${i}`)! };
}
type P = ReturnType<ReturnType<typeof setup>['p']>;

/** Runs the course like a person: jumps at the logs, goes round the walls, pushes against the ropes, fires at the nearest soldier. */
function trainee(p: P, state: GameState): Partial<PlayerInput> {
  const foe = [...state.enemies.values()].sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
  if (foe) return { fire: true, aim: Math.atan2(foe.z - p.z, foe.x - p.x), mz: Math.sin(state.tick / 14) };
  const want = p.x < 25.5 ? 4.5 : p.x < 31 ? -4.5 : p.slot * 2 - 1;
  const turning = p.x > 21.5 && p.x < 31 && Math.abs(want - p.z) > 1;
  const log = BOOTCAMP.boxes.some((b) => (b.look === 'log' || b.look === 'step') && b.h > p.y && b.x > p.x && b.x - p.x < 1.8);
  return { mx: turning ? 0 : 1, mz: Math.max(-1, Math.min(1, want - p.z)), jump: log };
}

describe('climbing', () => {
  const wall = BOOTCAMP.boxes.find((b) => b.climb)!;
  const before = (s: ReturnType<typeof setup>) => { Object.assign(s.p(0), { x: wall.x - 2, z: 0 }); s.state.zone = 1; };

  it('goes up and over by pushing against the wall, and cannot be jumped', () => {
    const s = setup();
    before(s);
    let climbed = false;
    for (let i = 0; i < TICK_RATE * 3 && !(climbed && s.p(0).grounded && s.p(0).y === 0); i++) { s.step([{ mx: 1 }]); climbed ||= s.p(0).climbing; }
    expect(climbed).toBe(true);
    expect(s.p(0).x).toBeGreaterThan(wall.x + wall.w);
    expect(s.p(0)).toMatchObject({ y: 0, climbing: false, grounded: true });
    for (const b of BOOTCAMP.boxes) if (b.climb) expect(b.h).toBeGreaterThan(11 ** 2 / 56);
  });

  it('letting go falls back down, and nobody fires while climbing', () => {
    const s = setup();
    before(s);
    for (let i = 0; i < 20; i++) s.step([{ mx: 1 }]);
    expect(s.p(0).climbing).toBe(true);
    expect(s.p(0).y).toBeGreaterThan(1);
    s.events.length = 0;
    for (let i = 0; i < 8; i++) s.step([{ mx: 1, fire: true }]);
    expect(s.events.some((e) => e.t === 'shot')).toBe(false);
    for (let i = 0; i < 30; i++) s.step([{}]);
    expect(s.p(0)).toMatchObject({ y: 0, climbing: false });
  });

  it('works in third person too', () => {
    const s = setup(1, 'shoulder');
    before(s);
    for (let i = 0; i < TICK_RATE * 4; i++) s.step([{ mx: 1, aim: 0, pitch: 0 }]);
    expect(s.p(0).x).toBeGreaterThan(wall.x + wall.w);
  });
});

describe('training course', () => {
  it('waits for both players at the finish line', () => {
    const s = setup(2);
    Object.assign(s.p(0), { x: 41 });
    Object.assign(s.p(1), { x: 32 });
    for (let i = 0; i < 10; i++) s.step([{}, {}]);
    expect(s.state).toMatchObject({ zone: 0, zoneActive: true });
    s.p(1).x = 41;
    s.step([{}, {}]);
    expect(s.state.zone).toBe(1);
    expect(s.events.some((e) => e.t === 'bonus' && e.key === 'stage')).toBe(true);
  });

  for (const [players, mode] of [[1, 'side'], [2, 'side'], [1, 'shoulder']] as const) {
    it(`${players} player(s) can finish it in ${mode}`, () => {
      const s = setup(players, mode);
      for (let i = 0; i < TICK_RATE * 180 && s.state.phase === 'playing'; i++) s.step(Array.from({ length: players }, (_, k) => ({ ...(mode === 'shoulder' ? { aim: 0 } : {}), ...trainee(s.p(k), s.state) })));
      console.log(`training players=${players} ${mode}: ${s.state.phase} in ${Math.round(s.state.played / TICK_RATE)} s`);
      expect(s.state).toMatchObject({ phase: 'victory', zone: 3 });
      expect(s.state.played).toBeGreaterThan(0);
    });
  }
});

it('a room opens the training camp only when asked for it, and it leaves the campaign alone', async () => {
  for (const [asked, id] of [[true, 'bootcamp'], ['yes', 'jungle-1'], [undefined, 'jungle-1']]) {
    const res = await post('/api/rooms', { solo: true, training: asked });
    const { room } = await connect(res.body);
    await until(() => room.state.phase === 'playing');
    expect(playedLevel(room.state)!.id).toBe(id);
    await room.leave();
  }
});

it('campaign advantages do not count in training', async () => {
  const res = await post('/api/rooms', { solo: true, training: true, loadout: 'heavy', progress: progressToken({ jungle: 5, beach: 5 }) });
  const { room } = await connect(res.body);
  await until(() => room.state.phase === 'playing');
  expect([...room.state.players.values()][0]).toMatchObject({ weapon: 'heavy', lives: PLAYER.lives });
});
