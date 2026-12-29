import { describe, expect, it } from 'vitest';
import { FLAG, GameState, LEVELS, PlayerState, TICK_RATE, encodeInput, medalOf, type Fx, type GameMode, type LevelId, type PlayerInput } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';

function setup(level: LevelId, players = 1, mode: GameMode = 'side') {
  const state = new GameState({ mode, level, solo: players === 1 });
  const events: Fx[] = [];
  const sim = new GameSim(state, LEVELS[level], (e) => events.push(e), () => 0.5);
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  state.phase = 'playing';
  sim.start(LEVELS[level].zones.length);
  let seq = 0;
  const step = (inputs: Partial<PlayerInput>[], ticks = 1) => {
    for (let t = 0; t < ticks && state.phase === 'playing'; t++) {
      inputs.forEach((o, i) => sim.pushInput(`p${i}`, encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o })));
      state.tick++;
      sim.tick();
    }
  };
  return { state, sim, events, step, flagX: LEVELS[level].flagX, p: (i: number) => state.players.get(`p${i}`)! };
}

describe.each(['jungle', 'bootcamp'] as const)('the flag of %s', (level) => {
  it.each(['side', 'shoulder'] as const)('gives the best prize to whoever jumps from the top of the stairs (%s)', (mode) => {
    const s = setup(level, 1, mode);
    const top = LEVELS[level].boxes.filter((b) => b.look === 'step').at(-1)!;
    for (let i = 0; i < TICK_RATE * 15 && s.p(0).flag === 0; i++) {
      const p = s.p(0);
      const last = p.y >= top.h - 0.01;
      const next = LEVELS[level].boxes.find((b) => b.look === 'step' && b.h > p.y + 0.01);
      // One step at a time, then a jump from the edge of the last one.
      const jump = last ? p.x > top.x + top.w / 2 : next !== undefined && next.x - next.w / 2 - p.x < 0.5;
      const climbing = !last && !p.grounded && next !== undefined && next.h > p.y;
      s.step([{ mx: climbing || last ? 1 : 0.4, mz: Math.max(-1, Math.min(1, -p.z)), aim: mode === 'shoulder' ? 0 : null, jump, sprint: last }]);
    }
    expect(s.p(0).flag).toBe(FLAG.prizes[0].points);
    expect(medalOf(s.p(0).flag)).toBe('gold');
    expect(s.state.phase).toBe('playing'); // slides down and celebrates first
    s.step([{ mx: 1 }], TICK_RATE * 5);
    expect(s.state).toMatchObject({ phase: 'victory', score: 5000 });
    expect(s.p(0).y).toBe(0);
    expect(s.events.filter((e) => e.t === 'bonus' && e.key === 'flag')).toHaveLength(1);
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
    const s = setup('jungle', 2);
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
    const s = setup('jungle', 2);
    Object.assign(s.p(0), { x: s.flagX, z: 0 });
    s.step([{}, {}], TICK_RATE * (FLAG.wait - 1));
    expect(s.state.phase).toBe('playing');
    s.step([{}, {}], TICK_RATE * 2);
    expect(s.state.phase).toBe('victory');
    expect(s.p(1).flag).toBe(0);
  });

  it('starts again without the flag', () => {
    const s = setup('jungle');
    Object.assign(s.p(0), { x: s.flagX, z: 0 });
    s.step([{}], TICK_RATE * 5);
    expect(s.sim.won).toBe(true);
    s.state.phase = 'playing';
    s.sim.start();
    expect(s.sim.won).toBe(false);
    expect(s.p(0).flag).toBe(0);
  });
});
