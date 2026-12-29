import type { PickupKind } from '../config.ts';
import { withFlag } from '../finale.ts';
import { inArea } from '../hazards.ts';
import type { Area, Box, Hazard, Level, Strike, WorldId, Zone } from '../level.ts';
import type { EnemyDef } from './enemies.ts';

export const LEVELS_PER_WORLD = 5;

/** Permanent advantages. The server adds up those of the worlds a player has completed. */
export interface Perks {
  lives: number;
  /** Fraction of enemy damage avoided. */
  armor: number;
  /** Fraction of hazard damage avoided. */
  shield: number;
  /** Extra ammunition, as a fraction. */
  ammo: number;
  /** Weapon in hand at the start of a level. */
  weapon: 'rifle' | 'spread' | 'laser';
}

type Template<T extends Hazard['type']> = Omit<Extract<Hazard, { type: T }>, 'type' | keyof Area | 'phase'> & { w: number; d: number };

export interface LevelSpec {
  /** Chooses where cover and hazards go. */
  seed: number;
  /** One text per zone: waves separated by `|`, enemies by spaces, `x3` repeats. `'grunt x3 | gunner drone'`. */
  zones: string[];
  /** How many of each hazard, and seconds between strikes. */
  pools?: number; pushes?: number; pulses?: number; strikeEvery?: number;
  /** Hand-made parts, in place of the generated ones. */
  custom?: Pick<Level, 'length' | 'boxes' | 'zones' | 'mounts'>;
}

export interface WorldSpec {
  id: WorldId;
  /** 1..5, shown to players. */
  difficulty: number;
  threat: number;
  gravity?: number;
  /** Every enemy of this world, by a name no other world uses. */
  enemies: Record<string, EnemyDef>;
  hazards: { pool?: Template<'pool'>; push?: Template<'push'>; pulse?: Template<'pulse'>; strike?: Omit<Strike, 'every'> };
  levels: LevelSpec[];
  reward: Partial<Perks>;
  /** A pair of T-Rex waits after the first zone, which has the meat to tame them. */
  trex?: boolean;
}

export interface World {
  id: WorldId; difficulty: number; enemies: Record<string, EnemyDef>; levels: readonly Level[]; reward: Partial<Perks>;
  boss: string; objective: string;
}

export function seededRandom(seed: number): () => number {
  let s = (seed * 48271) % 2147483647 || 1;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

const overlaps = (a: Area, b: Area, gap: number) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + gap;

function parseWaves(text: string, enemies: Record<string, EnemyDef>): string[][] {
  return text.split('|').map((wave) => {
    const out: string[] = [];
    for (const word of wave.trim().split(/\s+/)) {
      const times = /^x(\d+)$/.exec(word);
      if (times) { const last = out.at(-1)!; for (let i = 1; i < Number(times[1]); i++) out.push(last); continue; }
      if (!enemies[word]) throw new Error(`unknown enemy "${word}"`);
      out.push(word);
    }
    return out;
  });
}

function layZones(spec: LevelSpec, enemies: Record<string, EnemyDef>): Zone[] {
  let x = 16;
  return spec.zones.map((text, i): Zone => {
    const waves = parseWaves(text, enemies);
    // Reinforcements: the first wave again, with one more, unless it is a boss who calls for help.
    const again = waves[0]!.filter((k) => !['boss', 'objective'].includes(enemies[k]!.brain));
    if (!waves.flat().some((k) => enemies[k]!.brain === 'boss')) waves.push([...again, again[0]!]);
    const has = (brain: EnemyDef['brain']) => waves.flat().some((k) => enemies[k]!.brain === brain);
    const id = has('boss') ? 'boss' : has('objective') ? 'generator' : i === 0 ? 'patrol' : 'ambush';
    const triggerX = x;
    const gateX = triggerX + (id === 'boss' ? 27 : 20);
    x = gateX + 14;
    const side = (spec.seed + i) % 2 ? 1 : -1;
    const weapon: PickupKind = (spec.seed + i) % 2 ? 'spread' : 'laser';
    const pickups: Zone['pickups'] = [{ kind: weapon, x: triggerX - 5, z: side * 3.5 }];
    if (i > 0) pickups.push({ kind: 'health', x: triggerX - 4, z: -side * 4 });
    if (id === 'boss') pickups.push({ kind: 'life', x: triggerX - 6, z: 0 }, { kind: 'health', x: triggerX + 3, z: side * 5.5 });
    return { id, triggerX, gateX, waves, pickups };
  });
}

function layBoxes(rand: () => number, zones: Zone[], length: number): Box[] {
  const boxes: Box[] = [];
  const boss = zones.find((z) => z.id === 'boss');
  for (let x = 12; x < length - 8; x += 5 + rand() * 4) {
    if (boss && x > boss.triggerX + 1) break; // the arena stays open
    if (zones.some((z) => z.id === 'generator' && Math.abs(x - (z.gateX - 5)) < 4.5)) continue;
    const roll = rand();
    const side = rand() < 0.5 ? -1 : 1;
    if (roll < 0.4) boxes.push({ x, z: (rand() * 2 - 1) * 4.5, w: 2, d: 2, h: 1, look: 'crate' });
    else if (roll < 0.7) boxes.push({ x, z: side * 4.5, w: 4, d: 2.4, h: 1.8, look: 'ruin' });
    else if (roll < 0.87) boxes.push({ x, z: side * (1 + rand() * 3), w: 5, d: 1, h: 0.8, look: 'log' });
    else boxes.push({ x, z: side * rand() * 1.5, w: 1, d: 5, h: 0.8, look: 'log' });
  }
  if (boss) for (const z of [-4.5, 4.5]) boxes.push({ x: boss.triggerX + 5, z, w: 2, d: 2, h: 1, look: 'crate' });
  return boxes;
}

function layHazards(rand: () => number, w: WorldSpec, spec: LevelSpec, level: Pick<Level, 'length' | 'boxes' | 'zones' | 'halfWidth'>, stalls: Area[]): Hazard[] {
  const out: Hazard[] = [];
  const pickups = level.zones.flatMap((z) => z.pickups);
  const place = (size: { w: number; d: number }): Area | null => {
    for (let i = 0; i < 40; i++) {
      const a: Area = { w: size.w, d: size.d, x: 11 + rand() * (level.length - 18), z: (rand() * 2 - 1) * Math.max(0, level.halfWidth - size.d / 2 - 0.2) };
      if (level.boxes.some((b) => overlaps(a, b, 0.4)) || stalls.some((s) => overlaps(a, s, 0.2)) || out.some((h) => overlaps(a, h, 1.2)) || pickups.some((p) => inArea(a, p.x, p.z, 0.5))) continue;
      if (level.zones.some((z) => z.id === 'generator' && Math.abs(a.x - (z.gateX - 5)) < a.w / 2 + 2)) continue;
      return a;
    }
    return null;
  };
  const { pool, push, pulse } = w.hazards;
  const vary = (t: { w: number; d: number }) => ({ w: t.w * (0.8 + rand() * 0.4), d: t.d * (0.8 + rand() * 0.4) });
  if (push) for (let i = 0; i < (spec.pushes ?? 0); i++) { const a = place(push); if (a) out.push({ ...push, ...a, type: 'push', vz: push.vz * (rand() < 0.5 ? -1 : 1) }); }
  if (pool) for (let i = 0; i < (spec.pools ?? 0); i++) { const a = place(vary(pool)); if (a) out.push({ ...pool, ...a, type: 'pool' }); }
  if (pulse) for (let i = 0; i < (spec.pulses ?? 0); i++) { const a = place(pulse); if (a) out.push({ ...pulse, ...a, type: 'pulse', phase: rand() * pulse.period }); }
  return out;
}

/** Turns a world's data into playable levels, and refuses data that could not be played. */
export function defineWorld(w: WorldSpec): World {
  const fail = (why: string): never => { throw new Error(`world ${w.id}: ${why}`); };
  if (w.levels.length !== LEVELS_PER_WORLD) fail(`needs ${LEVELS_PER_WORLD} levels`);
  const named = (brain: EnemyDef['brain']) => Object.keys(w.enemies).find((k) => w.enemies[k]!.brain === brain) ?? fail(`has no ${brain}`);
  const levels = w.levels.map((spec, i): Level => {
    const rand = seededRandom(spec.seed);
    const zones = spec.custom?.zones ?? layZones(spec, w.enemies);
    const mounts = spec.custom?.mounts ?? (w.trex ? [-4.5, 4.5].map((z) => ({ x: zones[0]!.gateX + 3, z })) : []);
    if (w.trex && !spec.custom) zones[0]!.pickups.push(...[-3, 3].map((z): Zone['pickups'][number] => ({ kind: 'meat', x: zones[0]!.triggerX + 11, z })));
    const length = spec.custom?.length ?? zones.at(-1)!.gateX + 3;
    // Room for each T-Rex, from its head to its tail.
    const stalls = mounts.map(({ x, z }): Area => ({ x, z, w: 4.5, d: 2 }));
    const boxes = spec.custom?.boxes ?? layBoxes(rand, zones, length).filter((b) => !stalls.some((s) => overlaps(s, b, 0.2)));
    const base = { length, halfWidth: 7, boxes, zones };
    if (length > 150) fail(`level ${i + 1} is too long`);
    if ((zones.at(-1)!.id === 'boss') !== (i === LEVELS_PER_WORLD - 1)) fail('the boss belongs at the end of the last level, and only there');
    const { strike } = w.hazards;
    // The flag goes after everything else is laid out: that stretch has no enemies and no hazards.
    return {
      ...withFlag(base), id: `${w.id}-${i + 1}`, spawnX: 3, gravity: w.gravity ?? 1, threat: w.threat + i * 0.03, mounts,
      hazards: layHazards(rand, w, spec, base, stalls), strike: strike && spec.strikeEvery ? { ...strike, every: spec.strikeEvery } : null,
    };
  });
  return { id: w.id, difficulty: w.difficulty, enemies: w.enemies, levels, reward: w.reward, boss: named('boss'), objective: named('objective') };
}
