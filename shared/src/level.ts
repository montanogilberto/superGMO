import type { EnemyKind, PickupKind } from './config.ts';

/** Solid box standing on the ground: centre (x, z), size (w, d) and height h. */
export interface Box { x: number; z: number; w: number; d: number; h: number; look: 'crate' | 'ruin' | 'log' }

export interface Zone {
  id: 'patrol' | 'generator' | 'ambush' | 'boss';
  /** The zone starts when any player crosses this X. */
  triggerX: number;
  /** Nobody passes this X until the zone is cleared. */
  gateX: number;
  /** Each wave spawns when the previous one is nearly finished. */
  waves: EnemyKind[][];
  pickups: { kind: PickupKind; x: number; z: number }[];
}

export interface Level { id: string; length: number; halfWidth: number; spawnX: number; boxes: Box[]; zones: Zone[] }

export const JUNGLE: Level = {
  id: 'jungle',
  length: 150,
  halfWidth: 7,
  spawnX: 3,
  boxes: [
    { x: 11, z: -3, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 13, z: 3.5, w: 5, d: 1, h: 0.8, look: 'log' },
    { x: 25, z: 0, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 27, z: -4.5, w: 4, d: 2.4, h: 1.8, look: 'ruin' },
    { x: 30, z: 4, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 42, z: -1, w: 1, d: 5, h: 0.8, look: 'log' },
    { x: 46, z: 4.5, w: 4, d: 2.4, h: 1.8, look: 'ruin' },
    { x: 56, z: -3.5, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 58, z: 3.5, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 74, z: 1, w: 5, d: 1, h: 0.8, look: 'log' },
    { x: 78, z: -4.5, w: 4, d: 2.4, h: 1.8, look: 'ruin' },
    { x: 90, z: 2.5, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 95, z: -2.5, w: 3, d: 2, h: 1, look: 'ruin' },
    { x: 109, z: 0, w: 1, d: 6, h: 0.8, look: 'log' },
    { x: 124, z: -4.5, w: 2, d: 2, h: 1, look: 'ruin' },
    { x: 124, z: 4.5, w: 2, d: 2, h: 1, look: 'ruin' },
  ],
  zones: [
    {
      id: 'patrol', triggerX: 16, gateX: 36,
      waves: [['grunt', 'grunt', 'grunt'], ['grunt', 'gunner', 'grunt', 'gunner']],
      pickups: [{ kind: 'spread', x: 27, z: -4.5 }],
    },
    {
      id: 'generator', triggerX: 50, gateX: 68,
      waves: [['generator', 'gunner', 'grunt', 'grunt'], ['gunner', 'gunner', 'drone'], ['grunt', 'grunt', 'grunt', 'drone']],
      pickups: [{ kind: 'health', x: 46, z: 4.5 }],
    },
    {
      id: 'ambush', triggerX: 84, gateX: 102,
      waves: [['drone', 'drone', 'grunt', 'grunt'], ['gunner', 'gunner', 'drone', 'drone'], ['grunt', 'grunt', 'grunt', 'gunner', 'gunner']],
      pickups: [{ kind: 'laser', x: 78, z: -4.5 }, { kind: 'health', x: 93, z: 4 }],
    },
    {
      id: 'boss', triggerX: 120, gateX: 147,
      waves: [['boss']],
      pickups: [{ kind: 'health', x: 112, z: -4 }, { kind: 'spread', x: 112, z: 4 }, { kind: 'life', x: 115, z: 0 }],
    },
  ],
};
