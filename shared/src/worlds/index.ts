import type { Level, Mission } from '../level.ts';
import { alien } from './alien.ts';
import { beach } from './beach.ts';
import { city } from './city.ts';
import type { World } from './define.ts';
import { desert } from './desert.ts';
import type { EnemyDef } from './enemies.ts';
import { factory } from './factory.ts';
import { jungle } from './jungle.ts';
import { ocean } from './ocean.ts';
import { snow } from './snow.ts';
import { space } from './space.ts';
import { volcano } from './volcano.ts';

export { LEVELS_PER_WORLD, defineWorld, seededRandom, type LevelSpec, type Perks, type World, type WorldSpec } from './define.ts';
export type { BossMove, Brain, EnemyDef } from './enemies.ts';

/** The campaign, in order. To add a world, see docs/worlds.md. */
export const WORLDS: readonly World[] = [jungle, beach, city, desert, snow, volcano, factory, ocean, alien, space];

/** Every enemy of every world. */
export const ENEMIES: Readonly<Record<string, EnemyDef>> = Object.freeze(WORLDS.reduce<Record<string, EnemyDef>>((all, w) => {
  for (const [kind, def] of Object.entries(w.enemies)) {
    if (all[kind]) throw new Error(`enemy "${kind}" exists in two worlds`);
    all[kind] = def;
  }
  return all;
}, {}));

export function enemyDef(kind: string): EnemyDef {
  const def = ENEMIES[kind];
  if (!def) throw new Error(`unknown enemy "${kind}"`);
  return def;
}

export const findWorld = (id: unknown): World | null => WORLDS.find((w) => w.id === id) ?? null;
export const worldIndex = (id: string): number => WORLDS.findIndex((w) => w.id === id);
export const findLevel = (world: unknown, level: number): Level | null => findWorld(world)?.levels[level - 1] ?? null;
export function levelOf({ world, level }: Mission): Level {
  const found = findLevel(world, level);
  if (!found) throw new Error(`unknown level ${world}-${level}`);
  return found;
}

/** Checks untrusted data. */
export function parseMission(raw: unknown): Mission | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { world, level } = raw as { world?: unknown; level?: unknown };
  const w = findWorld(world);
  return w && typeof level === 'number' && Number.isInteger(level) && w.levels[level - 1] ? { world: w.id, level } : null;
}
