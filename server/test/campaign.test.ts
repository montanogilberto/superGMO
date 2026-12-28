import { describe, expect, it } from 'vitest';
import {
  ENEMIES, GameState, LEVELS_PER_WORLD, LevelManager, PLAYER, PlayerState, TICK_RATE, WORLDS, applyVictory, emptyProgress, encodeInput, frontier, inArea, levelOf, levelUnlocked,
  nextMission, parseMission, perksOf, pulseAt, worldUnlocked, type Hazard, type Level, type Progress,
} from '@sgmo/shared';
import { ProgressVault } from '../src/ProgressVault.ts';
import { GameSim } from '../src/sim/GameSim.ts';
import { simulate } from './balance.ts';

const FIRST: Progress = { cleared: { jungle: 5 }, xp: 0 };

describe('worlds', () => {
  it('has ten worlds, each with five levels, its own enemies, hazards, objective and boss', () => {
    expect(WORLDS).toHaveLength(10);
    expect(new Set(WORLDS.map((w) => w.boss)).size).toBe(10);
    for (const w of WORLDS) {
      expect(w.levels).toHaveLength(LEVELS_PER_WORLD);
      expect(Object.keys(w.enemies).length).toBeGreaterThanOrEqual(5);
      for (const l of w.levels) {
        expect(l.hazards.length + (l.strike ? 1 : 0), l.id).toBeGreaterThan(0);
        for (const kind of l.zones.flatMap((z) => z.waves.flat())) expect(w.enemies[kind], `${l.id}: ${kind}`).toBe(ENEMIES[kind]);
        for (const z of l.zones) for (const p of z.pickups) expect(l.hazards.some((h) => inArea(h, p.x, p.z)), `${l.id}: pickup in a hazard`).toBe(false);
      }
      for (const [kind, { head, height }] of Object.entries(w.enemies)) if (head) expect(head.from + 0.2, `${kind}: head out of reach`).toBeLessThan(height);
      expect(Object.values(w.enemies).some((e) => e.head) || w.id === 'factory', `${w.id}: nobody to headshot`).toBe(true); // the factory only has robots
      expect(w.levels[4]!.zones.at(-1)!.waves.flat()).toEqual([w.boss]);
      expect(Object.keys(w.reward).length).toBeGreaterThan(0);
    }
  });

  for (const w of WORLDS) it(`two players can win every level of ${w.id}`, () => {
    for (let level = 1; level <= LEVELS_PER_WORLD; level++) expect(simulate({ world: w.id, level }, 2, 3).phase, `${w.id}-${level}`).toBe('victory');
  });
});

describe('hazards', () => {
  const flat: Level = { ...levelOf({ world: 'jungle', level: 1 }), boxes: [], hazards: [], zones: levelOf({ world: 'jungle', level: 1 }).zones.map((z) => ({ ...z, triggerX: 90, pickups: [] })) };
  const area = { x: 10, z: 0, w: 6, d: 14 };
  function play(level: Level, ticks: number, x: number, mx = 0, shield = 0) {
    const state = new GameState();
    const sim = new GameSim(state, level, () => undefined, () => 0.5);
    state.players.set('p', new PlayerState({ slot: 0, name: 'P' }));
    state.phase = 'playing';
    sim.start(0, new Map([['p', { ...perksOf(emptyProgress()), shield }]]));
    const p = state.players.get('p')!;
    p.x = x;
    for (let i = 1; i <= ticks; i++) { sim.pushInput('p', encodeInput({ seq: i, mx, mz: 0, jump: false, crouch: false, fire: false, aim: null })); state.tick++; sim.tick(); }
    return p;
  }
  const hazard = (h: Hazard): Level => ({ ...flat, hazards: [h] });

  it('mud slows, lava burns, and the shield perk softens it', () => {
    const mud = play(hazard({ type: 'pool', look: 'mud', damage: 0, slow: 0.5, ...area }), 10, 9, 1);
    expect(mud.x - 9).toBeCloseTo((PLAYER.speed * 0.5 * 10) / TICK_RATE, 3);
    expect(mud.hp).toBe(100);
    const lava = hazard({ type: 'pool', look: 'lava', damage: 20, slow: 1, ...area });
    expect(play(lava, 32, 10).hp).toBe(80);
    expect(play(lava, 32, 10, 0, 0.5).hp).toBe(90);
  });
  it('a conveyor belt carries whoever stands still', () => {
    expect(play(hazard({ type: 'push', look: 'conveyor', vx: -3, vz: 0, air: false, ...area }), 20, 11).x).toBeCloseTo(9, 1);
  });
  it('a geyser hits once per eruption, only after its warning', () => {
    const h = { type: 'pulse', look: 'geyser', damage: 20, period: 3, warn: 1, active: 1, phase: 0, ...area } as const;
    expect([10, 40, 70].map((t) => pulseAt(h, t).stage)).toEqual(['idle', 'warn', 'active']);
    expect(play(hazard(h), 58, 10).hp).toBe(100);
    expect(play(hazard(h), 89, 10).hp).toBe(80);
  });
});

describe('campaign progress', () => {
  it('opens levels in order and worlds when the previous one is completed', () => {
    const p = emptyProgress();
    expect(levelUnlocked(p, { world: 'jungle', level: 1 })).toBe(true);
    expect(levelUnlocked(p, { world: 'jungle', level: 2 })).toBe(false);
    expect(worldUnlocked(p, 'beach')).toBe(false);
    expect(worldUnlocked(FIRST, 'beach')).toBe(true);
    expect(worldUnlocked(FIRST, 'city')).toBe(false);
    expect(frontier(FIRST)).toEqual({ world: 'beach', level: 1 });
    expect(nextMission({ world: 'space', level: 5 })).toBeNull();
  });

  it('the whole campaign can be played through LevelManager, and nothing can be skipped', () => {
    let p = emptyProgress();
    const manager = new LevelManager(p);
    for (let i = 0; i < 50; i++) {
      expect(manager.advance(p)).toBe(false); // not won yet
      const { progress, reward } = applyVictory(p, manager.mission, { kills: 10, livesLost: 0 });
      expect(reward.firstClear).toBe(true);
      expect(reward.worldReward !== null).toBe(i % 5 === 4);
      p = progress;
      expect(manager.advance(p)).toBe(i < 49);
    }
    expect(perksOf(p)).toMatchObject({ lives: 4, weapon: 'laser' });
  });

  it('repeating a level, or winning one that is still locked, gives experience only', () => {
    const again = applyVictory(FIRST, { world: 'jungle', level: 2 }, { kills: 0, livesLost: 1 });
    expect(again.reward).toMatchObject({ firstClear: false, worldReward: null });
    expect(again.progress.cleared).toEqual({ jungle: 5 });
    expect(applyVictory(emptyProgress(), { world: 'space', level: 5 }, { kills: 0, livesLost: 0 }).progress.cleared).toEqual({});
  });

  it('rejects missions that do not exist', () => {
    for (const bad of [null, 'jungle', {}, { world: 'jungle' }, { world: 'jungle', level: 0 }, { world: 'jungle', level: 6 }, { world: 'jungle', level: 1.5 }, { world: 'jungle', level: '1' }, { world: 'constructor', level: 1 }]) expect(parseMission(bad)).toBeNull();
  });

  it('signed progress cannot be altered, borrowed from an account or read with another key', () => {
    const vault = new ProgressVault('a-secret-for-this-test');
    const token = vault.seal(FIRST, null);
    expect(vault.open(token, null)).toEqual(FIRST);
    expect(vault.open(token, 7)).toEqual(FIRST); // a guest who later signs in keeps it
    const forged = Buffer.from(JSON.stringify({ v: 1, u: null, p: { cleared: { jungle: 5, beach: 5 }, xp: 9 } })).toString('base64url');
    for (const bad of [`${forged}.${token.split('.')[1]}`, forged, '', 'a.b', 'a.b.c', 5, `${token}x.y`, 'x'.repeat(2000)]) expect(vault.open(bad, null)).toBeNull();
    expect(new ProgressVault(null).open(token, null)).toBeNull();
    const own = vault.seal(FIRST, 7);
    expect(vault.open(own, 7)).toEqual(FIRST);
    expect(vault.open(own, 8)).toBeNull();
    expect(vault.open(own, null)).toBeNull();
  });
});
