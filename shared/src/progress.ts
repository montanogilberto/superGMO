import type { Mission, WorldId } from './level.ts';
import { LEVELS_PER_WORLD, WORLDS, worldIndex, type Perks } from './worlds/index.ts';

/** One player's campaign. Only the server changes it (see server/src/ProgressVault.ts). */
export interface Progress {
  /** Levels won in each world. They are won in order, so a count is enough. */
  cleared: Partial<Record<WorldId, number>>;
  xp: number;
}
export const emptyProgress = (): Progress => ({ cleared: {}, xp: 0 });

/** Rebuilds progress from stored data, ignoring whatever does not fit the current campaign. */
export function parseProgress(raw: unknown): Progress {
  const p = emptyProgress();
  if (typeof raw !== 'object' || raw === null) return p;
  const { cleared, xp } = raw as { cleared?: Record<string, unknown>; xp?: unknown };
  const count = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);
  for (const w of WORLDS) { const n = count(cleared?.[w.id], LEVELS_PER_WORLD); if (n > 0) p.cleared[w.id] = n; }
  p.xp = count(xp, 1e9);
  return p;
}

export const clearedIn = (p: Progress, world: WorldId): number => p.cleared[world] ?? 0;
export const worldCompleted = (p: Progress, world: WorldId): boolean => clearedIn(p, world) >= LEVELS_PER_WORLD;
/** The first world is open; every other one opens when the previous one is completed. */
export function worldUnlocked(p: Progress, world: WorldId): boolean {
  const i = worldIndex(world);
  return i === 0 || (i > 0 && worldCompleted(p, WORLDS[i - 1]!.id));
}
export const levelUnlocked = (p: Progress, { world, level }: Mission): boolean => worldUnlocked(p, world) && level >= 1 && level <= Math.min(LEVELS_PER_WORLD, clearedIn(p, world) + 1);

/** The level that comes after, or null at the end of the campaign. */
export function nextMission({ world, level }: Mission): Mission | null {
  if (level < LEVELS_PER_WORLD) return { world, level: level + 1 };
  const next = WORLDS[worldIndex(world) + 1];
  return next ? { world: next.id, level: 1 } : null;
}

/** Where a player left off. */
export function frontier(p: Progress): Mission {
  for (const w of WORLDS) if (!worldCompleted(p, w.id)) return { world: w.id, level: clearedIn(p, w.id) + 1 };
  return { world: WORLDS.at(-1)!.id, level: LEVELS_PER_WORLD };
}

export function perksOf(p: Progress): Perks {
  const sum: Perks = { lives: 0, armor: 0, shield: 0, ammo: 0, weapon: 'rifle' };
  for (const { id, reward } of WORLDS) {
    if (!worldCompleted(p, id)) continue;
    sum.lives += reward.lives ?? 0; sum.armor += reward.armor ?? 0; sum.shield += reward.shield ?? 0; sum.ammo += reward.ammo ?? 0;
    if (reward.weapon) sum.weapon = reward.weapon;
  }
  return sum;
}

export interface Performance { kills: number; livesLost: number; /** Points won at the flagpole: a hundredth of them is experience. */ flag?: number }
/** What one player takes home from a victory. */
export interface Reward { xp: number; firstClear: boolean; /** Set when this victory completed the world. */ worldReward: Partial<Perks> | null }

/** Each player is rewarded for their own play. A level that was still locked for them gives experience, not progress. */
export function applyVictory(p: Progress, mission: Mission, { kills, livesLost, flag = 0 }: Performance): { progress: Progress; reward: Reward } {
  const index = worldIndex(mission.world);
  const firstClear = levelUnlocked(p, mission) && mission.level === clearedIn(p, mission.world) + 1;
  const base = 60 + index * 25 + mission.level * 15 + (mission.level === LEVELS_PER_WORLD ? 100 : 0);
  const xp = (firstClear ? 2 : 1) * base + kills * 5 + (livesLost === 0 ? 50 : 0) + Math.round(flag / 100);
  const progress: Progress = { cleared: { ...p.cleared, ...(firstClear ? { [mission.world]: mission.level } : {}) }, xp: p.xp + xp };
  const completed = firstClear && mission.level === LEVELS_PER_WORLD;
  return { progress, reward: { xp, firstClear, worldReward: completed ? WORLDS[index]!.reward : null } };
}

/** Rank grows with experience, ever more slowly. */
export const rankOf = (xp: number): number => 1 + Math.floor(Math.sqrt(xp / 150));
