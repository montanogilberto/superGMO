import { DT } from './config.ts';
import type { PlayerInput } from './movement.ts';

/** Flat, round piece of land. `y`: height of its top. */
export interface Island { x: number; z: number; r: number; y: number }
/** Scenery players walk around. `r`: how much ground it takes. */
export interface Scenery { x: number; z: number; r: number; look: 'tent' | 'target' | 'tree' | 'colossus' | 'trex' }
/** Where a portal leads: the training camp, or the jungle of the campaign. */
export type PlaceId = 'bootcamp' | 'jungle';
/** A place of the map: its island, and the button that enters it. */
export interface Place { id: PlaceId; island: Island; portal: { x: number; z: number }; scenery: Scenery[] }

const CAMP: Island = { x: 0, z: 0, r: 8, y: 0 };
const ISLET: Island = { x: 15, z: 4, r: 2.4, y: 0.7 };
const JUNGLE_LAND: Island = { x: 32, z: -2, r: 10, y: 1.6 };

/** To add a world: its id in PlaceId, an entry here, and a bridge to it. */
export const PLACES: readonly Place[] = [
  {
    id: 'bootcamp', island: CAMP, portal: { x: 0, z: -1 },
    scenery: [
      { x: -4.6, z: -3.6, r: 1.5, look: 'tent' }, { x: 3.4, z: -5.8, r: 1.5, look: 'tent' }, { x: 5.9, z: -3.6, r: 0.6, look: 'target' }, { x: 6.6, z: -1.8, r: 0.6, look: 'target' },
      { x: -6.4, z: 0.6, r: 0.6, look: 'tree' },
    ],
  },
  {
    id: 'jungle', island: JUNGLE_LAND, portal: { x: 33, z: -2.5 },
    scenery: [
      { x: 37.4, z: -7, r: 1.7, look: 'colossus' }, { x: 38.8, z: 0.4, r: 1.3, look: 'trex' },
      ...[[25.6, -6], [27.6, -8.4], [30, -9.6], [33.5, -10.2], [39.8, -5.6], [40.6, -2.8], [36.8, 4.8], [29, 5.8], [25, 3.6]].map(([x, z]): Scenery => ({ x: x!, z: z!, r: 0.7, look: 'tree' })),
    ],
  },
];
export const ISLANDS: readonly Island[] = [CAMP, ISLET, JUNGLE_LAND];
export const BRIDGES: readonly (readonly [Island, Island])[] = [[CAMP, ISLET], [ISLET, JUNGLE_LAND]];
/** Still under construction: seen from the map, but nothing leads there. */
export const NEXT_ISLAND: Island = { x: 57, z: 1, r: 8, y: 2.2 };

export const MAP = { speed: 6.5, /** Half the width players can walk on. */ bridge: 0.9, /** A player this close to the middle of a portal is on it. */ portal: 1.7, body: 0.35 } as const;

/** The felt of an island reaches a little past its shore, so bridges only slope beyond this. */
const LIP = 0.7;
/** Where the straight line between two islands is at (x, z): 0 on the first, 1 on the second. */
function along([a, b]: readonly [Island, Island], x: number, z: number): { t: number; px: number; pz: number } {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const length = Math.hypot(dx, dz);
  const s = Math.min(length, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / length));
  return { t: Math.min(1, Math.max(0, (s - a.r - LIP) / (length - a.r - b.r - 2 * LIP))), px: a.x + (dx * s) / length, pz: a.z + (dz * s) / length };
}

/** The point itself when it is on land or on a bridge, otherwise the nearest one that is. */
export function ontoLand(x: number, z: number): { x: number; z: number } {
  let best = { x, z };
  let gap = Infinity;
  const consider = (cx: number, cz: number, r: number) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d - r >= gap) return;
    gap = d - r;
    best = d <= r ? { x, z } : { x: cx + ((x - cx) * r) / d, z: cz + ((z - cz) * r) / d };
  };
  for (const i of ISLANDS) consider(i.x, i.z, i.r - MAP.body);
  for (const b of BRIDGES) { const { px, pz } = along(b, x, z); consider(px, pz, MAP.bridge); }
  return best;
}

/** Height of the ground. Bridges slope from one shore to the other. */
export function mapHeight(x: number, z: number): number {
  for (const i of ISLANDS) if (Math.hypot(x - i.x, z - i.z) <= i.r) return i.y;
  let y = 0;
  let near = Infinity;
  for (const b of BRIDGES) {
    const { t, px, pz } = along(b, x, z);
    const d = Math.hypot(x - px, z - pz);
    if (d < near) { near = d; y = b[0].y + (b[1].y - b[0].y) * t; }
  }
  return y;
}

/** One tick of walking on the map. The server decides with it and the browser predicts with it. */
export function stepMap(m: { x: number; y: number; z: number; facing: number }, i: Pick<PlayerInput, 'mx' | 'mz'>): void {
  let to = { x: m.x + i.mx * MAP.speed * DT, z: m.z + i.mz * MAP.speed * DT };
  for (const { scenery } of PLACES) for (const s of scenery) {
    const d = Math.hypot(to.x - s.x, to.z - s.z);
    const r = s.r + MAP.body;
    if (d < r && d > 0) to = { x: s.x + ((to.x - s.x) * r) / d, z: s.z + ((to.z - s.z) * r) / d };
  }
  to = ontoLand(to.x, to.z);
  m.x = to.x;
  m.z = to.z;
  m.y = mapHeight(to.x, to.z);
  if (Math.hypot(i.mx, i.mz) > 0.1) m.facing = Math.atan2(i.mz, i.mx);
}

/** The world whose portal this is, or null. */
export function portalAt(x: number, z: number): PlaceId | null {
  return PLACES.find(({ portal }) => Math.hypot(x - portal.x, z - portal.z) <= MAP.portal)?.id ?? null;
}

/** The world everyone is about to enter: all of them have to be on its portal. */
export function gatheredAt(players: Iterable<{ x: number; z: number }>): PlaceId | null {
  let world: PlaceId | null = null;
  for (const p of players) {
    const at = portalAt(p.x, p.z);
    if (!at || (world && world !== at)) return null;
    world = at;
  }
  return world;
}

/** Beside the portal of a world, not on it. */
export function arrivalAt(id: PlaceId, slot: number): { x: number; y: number; z: number } {
  const { portal } = PLACES.find((p) => p.id === id) ?? PLACES[0]!;
  const x = portal.x + (slot === 0 ? -1 : 1);
  const z = portal.z + MAP.portal + 1.4;
  return { x, y: mapHeight(x, z), z };
}

/** The place of the map a match belongs to, or null when its world is not on it yet. */
export function placeOf(s: { training: boolean; world: string }): PlaceId | null {
  return s.training ? 'bootcamp' : s.world === 'jungle' ? 'jungle' : null;
}
