import { describe, expect, it } from 'vitest';
import { BOSS_CANNON, GameState, NET, PLAYER, PlayerState, RESPAWN, SCORE, TICK_RATE, encodeInput, levelOf, type Fx, type PlayerInput } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';
import { Bot } from './bot.ts';

/** The Iron Colossus' lair, laid out by hand. */
const JUNGLE = levelOf({ world: 'jungle', level: 5 });

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

function setup(players = 2, seed = 7) {
  const state = new GameState();
  const events: Fx[] = [];
  const sim = new GameSim(state, JUNGLE, (e) => events.push(e), rng(seed));
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  Object.assign(state, { world: 'jungle', level: 5 });
  state.phase = 'playing';
  sim.start();
  const run = (ticks: number, each?: () => void) => { for (let i = 0; i < ticks && state.phase === 'playing'; i++) { each?.(); state.tick++; sim.tick(); } };
  const p = (i: number) => state.players.get(`p${i}`)!;
  return { state, sim, events, run, p };
}
let seq = 0;
const input = (o: Partial<PlayerInput> = {}) => encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o });

describe('movement authority', () => {
  it('moves both players independently, with jump and crouch', () => {
    const { sim, run, p } = setup();
    run(30, () => { sim.pushInput('p0', input({ mx: 1 })); sim.pushInput('p1', input({ mz: 1 })); });
    expect(p(0).x).toBeCloseTo(JUNGLE.spawnX + PLAYER.speed, 1);
    expect(p(1).x).toBeCloseTo(JUNGLE.spawnX, 5);
    run(3, () => { sim.pushInput('p0', input({ jump: true })); sim.pushInput('p1', input({ crouch: true })); });
    expect(p(0).y).toBeGreaterThan(0.5);
    expect(p(1).crouch).toBe(true);
  });

  it('ignores speed hacks: ten times the inputs does not move faster', () => {
    const { sim, run, p } = setup();
    run(60, () => { for (let i = 0; i < 10; i++) sim.pushInput('p0', input({ mx: 1 })); sim.pushInput('p1', input({ mx: 1 })); });
    expect(p(0).x - p(1).x).toBeLessThan((NET.maxQueuedInputs * PLAYER.speed) / TICK_RATE + 0.01);
  });

  it('rejects malformed, oversized and replayed input', () => {
    const { sim, run, p } = setup();
    for (const bad of [null, {}, [], [1, 2], ['a', 0, 0, 0, null], [1, NaN, 0, 0, null], [1, Infinity, 0, 0, null], [-5, 0, 0, 0, null], [1.5, 0, 0, 0, null], [1, 0, 0, 0, 'x']]) {
      expect(sim.pushInput('p0', bad)).toBe(false);
    }
    const s = ++seq;
    expect(sim.pushInput('p0', [s, 99999, 0, 0, null])).toBe(true);
    expect(sim.pushInput('p0', [s, 100, 0, 0, null])).toBe(false);
    run(1);
    expect(p(0).x - JUNGLE.spawnX).toBeLessThanOrEqual(PLAYER.speed / TICK_RATE + 1e-3);
  });

  it('keeps players inside the leash and behind the zone gate', () => {
    const { sim, state, run, p } = setup();
    p(1).lives = 9;
    run(400, () => { sim.pushInput('p0', input({ mx: 1, mz: Math.sin(seq / 20) })); state.enemies.clear(); });
    expect(p(0).x - p(1).x).toBeLessThanOrEqual(24.01);
  });
});

describe('cooperative rules', () => {
  it('rewards teamwork only when both players hit the same enemy', () => {
    const { sim, state, events, run, p } = setup();
    p(0).x = 5; p(0).z = -1; p(1).x = 5; p(1).z = 1;
    sim.spawnEnemy('generator', 14, 0);
    run(300, () => { for (const k of ['p0', 'p1']) sim.pushInput(k, input({ fire: true, aim: 0 })); });
    expect(state.enemies.size).toBe(0);
    expect(events.some((e) => e.t === 'bonus' && e.key === 'teamwork')).toBe(true);
    expect(state.score).toBe(500 * SCORE.teamworkMultiplier);
  });

  it('a downed player can be rescued and the other keeps fighting', () => {
    const { sim, run, p } = setup();
    p(0).hp = 1; p(0).x = 10; p(0).z = 0; p(1).x = 10; p(1).z = 6;
    const id = sim.spawnEnemy('grunt', 11, 0);
    run(60);
    expect(p(0).status).toBe('downed');
    expect(p(1).status).toBe('alive');
    sim.state.enemies.delete(id);
    p(1).z = 1;
    run(RESPAWN.reviveSeconds * TICK_RATE + 5);
    expect(p(0).status).toBe('alive');
    expect(p(0).hp).toBe(PLAYER.maxHp * RESPAWN.reviveHp);
    expect(p(0).lives).toBe(PLAYER.lives);
  });

  it('without a rescue it costs a life, then the player respawns', () => {
    const { run, p } = setup();
    p(0).status = 'downed'; p(0).timer = RESPAWN.downedSeconds; p(1).x = 20;
    run(RESPAWN.downedSeconds * TICK_RATE + 2);
    expect(p(0)).toMatchObject({ status: 'respawning', lives: PLAYER.lives - 1 });
    run(RESPAWN.respawnSeconds * TICK_RATE + 2);
    expect(p(0)).toMatchObject({ status: 'alive', hp: PLAYER.maxHp, invulnerable: true });
  });

  it('is game over only when both players are out of lives', () => {
    const { sim, state, run, p } = setup();
    p(0).lives = 0; p(0).status = 'out';
    run(10);
    expect(state.phase).toBe('playing');
    p(1).lives = 1; p(1).hp = 1;
    sim.spawnEnemy('grunt', p(1).x + 1, p(1).z);
    run(120);
    expect(state.phase).toBe('gameover');
  });
});

describe('the boss', () => {
  it('fires its volley from the cannon at the player, and keeps the sweep low enough to crouch under', () => {
    for (const z of [-4, 0, 4]) {
      const { sim, state, events, run, p } = setup(1);
      sim.start(3);
      p(0).x = 126; p(0).z = z;
      let volley: Extract<Fx, { t: 'shot' }>[] = [];
      let muzzle = { x: 0, z: 0 };
      let hurt = false;
      run(TICK_RATE * 9, () => {
        p(0).hp = Math.max(p(0).hp, 1);
        const boss = [...state.enemies.values()].find((e) => e.kind === 'boss');
        const shots = events.filter((e) => e.t === 'shot' && e.cannon) as typeof volley;
        if (volley.length === 0 && boss && shots.length > 0) {
          volley = shots;
          const [cos, sin] = [Math.cos(boss.facing), Math.sin(boss.facing)];
          muzzle = { x: boss.x + cos * BOSS_CANNON.forward + sin * BOSS_CANNON.left, z: boss.z + sin * BOSS_CANNON.forward - cos * BOSS_CANNON.left };
        }
        hurt ||= volley.length > 0 && events.some((e) => e.t === 'end' && e.hit === 'player' && volley.some((v) => v.id === e.id));
      });
      expect(volley).toHaveLength(3);
      for (const s of volley) { expect(s.y).toBe(BOSS_CANNON.height); expect(s.x).toBeCloseTo(muzzle.x, 1); expect(s.z).toBeCloseTo(muzzle.z, 1); }
      expect(hurt).toBe(true);
      const sweep = events.filter((e) => e.t === 'shot' && e.cannon && e.y !== BOSS_CANNON.height) as typeof volley;
      expect(sweep.length).toBeGreaterThanOrEqual(9);
      for (const s of sweep) { expect(s.y).toBeGreaterThan(PLAYER.crouchHeight); expect(s.vy).toBe(0); }
    }
  });
});

describe('full mission', () => {
  for (const players of [2, 1]) {
    it(`${players} player(s) can clear every zone and the boss`, () => {
      const wins = [1, 2, 3, 4, 5].map((seed) => {
        const { sim, state, events, run } = setup(players, seed * 101);
        const bots = [...state.players.keys()].map((k) => ({ k, bot: new Bot(k) }));
        let seen = 0;
        run(TICK_RATE * 60 * 8, () => {
          for (const { k, bot } of bots) { bot.onFx(events.slice(seen), state.tick); sim.pushInput(k, bot.think(state)); }
          seen = events.length;
        });
        console.log(`players=${players} seed=${seed} ${state.phase} zone=${state.zone} t=${Math.round(state.tick / 30)}s score=${state.score} lives=${[...state.players.values()].map((p) => p.lives)}`);
        return state.phase === 'victory';
      });
      expect(wins.filter(Boolean).length).toBeGreaterThanOrEqual(players === 2 ? 3 : 1);
    });
  }
});
