import { emptyProgress, WORLDS, type WorldId } from '@sgmo/shared';
import { describe, expect, it } from 'vitest';
import type { WorldModule } from '../src/game/worldModule';
import { WORLD_TEXT } from '../src/i18n/worlds';
import { readToken } from '../src/utils/progress';

const modules = import.meta.glob<{ default: WorldModule }>('../src/worlds/*.ts');
const load = async (id: WorldId) => (await modules[`../src/worlds/${id}.ts`]!()).default;

describe('world modules', () => {
  it.each(WORLDS.map((w) => [w.id, w] as const))('%s: draws every enemy and hazard of its rules, and has its own light and music', async (id, world) => {
    const m = await load(id);
    expect(Object.keys(m.enemies).sort()).toEqual(Object.keys(world.enemies).sort());
    for (const make of Object.values(m.enemies)) expect(make().root.children.length).toBeGreaterThan(0);
    for (const level of world.levels) for (const h of level.hazards) if ('look' in h) expect(m.hazards, `${level.id}`).toHaveProperty(h.look);
    for (const lang of ['es', 'en'] as const) expect(WORLD_TEXT[lang][id].levels).toHaveLength(world.levels.length);
  });
  it('no two worlds share light or music', async () => {
    const all = await Promise.all(WORLDS.map((w) => load(w.id)));
    expect(new Set(all.map((m) => JSON.stringify(m.light))).size).toBe(WORLDS.length);
    expect(new Set(all.map((m) => JSON.stringify(m.music))).size).toBe(WORLDS.length);
  });
});

describe('saved progress', () => {
  it('a damaged one counts as none, instead of breaking the game', () => {
    for (const bad of [null, '', 'x', 'a.b', '%%%.x', btoa('null') + '.x', btoa('{"p":7}') + '.x']) expect(readToken(bad).progress).toEqual(emptyProgress());
  });
});
