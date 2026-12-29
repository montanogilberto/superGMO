import { describe, expect, it } from 'vitest';
import { BOOTCAMP, FLAG, GameState, PlayerState, TICK_RATE, WORLDS, applyVictory, emptyProgress, encodeInput, medalOf, type Fx, type GameMode, type Level, type PlayerInput } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';

const ALL = [BOOTCAMP, ...WORLDS.flatMap((w) => w.levels)];
const JUNGLE = WORLDS[0]!.levels[4]!;

function setup(level: Level, players = 1, mode: GameMode = 'side') {
  const state = new GameState({ mode, solo: players === 1 });
  const events: Fx[] = [];
  const sim = new GameSim(state, level, (e) => events.push(e), () => 0.5);
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  state.phase = 'playing';
  sim.start(Infinity);
  let seq = 0;
  const step = (inputs: Partial<PlayerInput>[], ticks = 1) => {
    for (let t = 0; t < ticks && state.phase === 'playing'; t++) {
      inputs.forEach((o, i) => sim.pushInput(`p${i}`, encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o })));
      state.tick++;
      sim.tick();
    }
  };
  return { state, sim, events, step, flagX: level.flagX, p: (i: number) => state.players.get(`p${i}`)! };
}

describe.each(ALL.map((level) => ({ id: level.id, level })))('the flag of $id', ({ level }) => {
  it.each(['side', 'shoulder'] as const)('gives the best prize to whoever jumps from the top of the stairs (%s)', (mode) => {
    const s = setup(level, 1, mode);
    const top = level.boxes.filter((b) => b.look === 'step').at(-1)!;
    // Like a person: lands on each step in turn, steering in the air, then jumps from the edge of the last one.
    let stood = 0;
    for (let i = 0; i < TICK_RATE * 25 && s.p(0).flag === 0; i++) {
      const p = s.p(0);
      if (p.grounded) stood = p.y;
      const last = stood >= top.h - 0.01;
      const next = level.boxes.find((b) => b.look === 'step' && b.h > stood + 0.01);
      const jump = last ? p.x > top.x + top.w / 2 : next!.x - next!.w / 2 - p.x < 0.5;
      const mx = last ? 1 : p.grounded ? 0.4 : Math.max(-1, Math.min(1, (next!.x - p.x) * 2));
      s.step([{ mx, mz: Math.max(-1, Math.min(1, -p.z)), aim: mode === 'shoulder' ? 0 : null, jump, sprint: last }]);
    }
    expect(s.p(0).flag).toBe(FLAG.prizes[0].points);
    expect(medalOf(s.p(0).flag)).toBe('gold');
    expect(s.state.phase).toBe('playing'); // slides down and celebrates first
    s.step([{ mx: 1 }], TICK_RATE * 5);
    expect(s.state).toMatchObject({ phase: 'victory', score: 5000 });
    expect(s.p(0).y).toBe(0);
    expect(s.events.filter((e) => e.t === 'bonus' && e.key === 'flag')).toHaveLength(1);
  });

  it('stands clear of enemies and hazards', () => {
    const from = level.boxes.find((b) => b.look === 'step')!.x - 0.7;
    expect(from).toBeGreaterThan(level.zones.at(-1)!.gateX);
    for (const h of level.hazards) expect(h.x + h.w / 2).toBeLessThan(from);
    expect(level.length).toBeGreaterThan(level.flagX);
  });

  it.each([-6.5, 0, 6.5])('cannot be missed: from the ground at z %f it gives the smallest prize', (z) => {
    const s = setup(level);
    Object.assign(s.p(0), { x: s.flagX - 2, z });
    s.step([{ mx: 1 }], TICK_RATE * 2);
    expect(s.p(0)).toMatchObject({ flag: 500, y: 0, z: 0 });
    s.step([{}], TICK_RATE * 3);
    expect(s.state.phase).toBe('victory');
  });
});

describe('the flag with two players', () => {
  it('waits for both, and pays each one', () => {
    const s = setup(JUNGLE, 2);
    Object.assign(s.p(0), { x: s.flagX, y: 3.5, z: 0 });
    s.step([{}, {}], TICK_RATE * 5);
    expect(s.state.phase).toBe('playing');
    Object.assign(s.p(1), { x: s.flagX, y: 0, z: 0 });
    const { played } = s.state;
    s.step([{}, {}], TICK_RATE * 5);
    expect(s.state).toMatchObject({ phase: 'victory', score: s.p(0).flag + 500 });
    expect(s.state.played - played).toBeLessThanOrEqual(1); // the clock stops at the flag
  });

  it('does not wait for ever', () => {
    const s = setup(JUNGLE, 2);
    Object.assign(s.p(0), { x: s.flagX, z: 0 });
    s.step([{}, {}], TICK_RATE * (FLAG.wait - 1));
    expect(s.state.phase).toBe('playing');
    s.step([{}, {}], TICK_RATE * 2);
    expect(s.state.phase).toBe('victory');
    expect(s.p(1).flag).toBe(0);
  });

  it('starts again without the flag', () => {
    const s = setup(JUNGLE);
    Object.assign(s.p(0), { x: s.flagX, z: 0 });
    s.step([{}], TICK_RATE * 5);
    expect(s.sim.won).toBe(true);
    s.state.phase = 'playing';
    s.sim.start();
    expect(s.sim.won).toBe(false);
    expect(s.p(0).flag).toBe(0);
  });
});

it('the prize also counts as experience', () => {
  const xp = (flag: number) => applyVictory(emptyProgress(), { world: 'jungle', level: 1 }, { kills: 0, livesLost: 0, flag }).reward.xp;
  expect(xp(5000) - xp(0)).toBe(50);
});
