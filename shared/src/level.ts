import type { EnemyKind, PickupKind } from './config.ts';

/** Solid box standing on the ground: centre (x, z), size (w, d) and height h. */
export interface Box { x: number; z: number; w: number; d: number; h: number; look: 'crate' | 'ruin' | 'log' | 'ropes' | 'net' | 'step';
  /** Players go up its sides by pushing against them. Too high to jump. */
  climb?: boolean }

export interface Zone {
  id: 'patrol' | 'generator' | 'ambush' | 'boss' | 'run' | 'climb' | 'fight';
  /** The zone starts when any player crosses this X. */
  triggerX: number;
  /** Nobody passes this X until the zone is cleared. */
  gateX: number;
  /** Each wave spawns when the previous one is nearly finished. */
  waves: EnemyKind[][];
  /** Without enemies: the zone is cleared when every player still in the game has passed this X. */
  finishX?: number;
  pickups: { kind: PickupKind; x: number; z: number }[];
}

export type LevelId = 'jungle' | 'bootcamp';
export interface Level { id: LevelId; length: number; halfWidth: number; spawnX: number; /** The flagpole, in the middle of the path. */ flagX: number; boxes: Box[]; zones: Zone[];
  /** Where each T-Rex waits, in pairs: a player alone finds only the first of each pair. */
  mounts: { x: number; z: number }[] }

/** Stairs before the flagpole: jumping from the last step reaches its top. */
const STEP = 1.4;
const stairs = (from: number): Box[] => [0.8, 1.6, 2.4, 3.2].map((h, i) => ({ x: from + STEP * (i + 0.5), z: 0, w: STEP, d: 4, h, look: 'step' }));
/** From the first step to the pole. */
const STAIRS_TO_FLAG = 8.5;

export const JUNGLE: Level = {
  id: 'jungle',
  length: 172,
  flagX: 153 + STAIRS_TO_FLAG,
  halfWidth: 7,
  spawnX: 3,
  // After the patrol, and more before the boss for whoever lost theirs. The meat is in the zone before each pair.
  mounts: [{ x: 39, z: -4.5 }, { x: 39, z: 4.5 }, { x: 106, z: -4.5 }, { x: 106, z: 4.5 }],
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
    ...stairs(153),
  ],
  zones: [
    {
      id: 'patrol', triggerX: 16, gateX: 36,
      waves: [['grunt', 'grunt', 'grunt'], ['grunt', 'gunner', 'grunt', 'gunner']],
      pickups: [{ kind: 'spread', x: 27, z: -4.5 }, { kind: 'meat', x: 25, z: 0 }, { kind: 'meat', x: 30, z: 4 }],
    },
    {
      id: 'generator', triggerX: 50, gateX: 68,
      waves: [['generator', 'gunner', 'grunt', 'grunt'], ['gunner', 'gunner', 'drone'], ['grunt', 'grunt', 'grunt', 'drone']],
      pickups: [{ kind: 'health', x: 46, z: 4.5 }],
    },
    {
      id: 'ambush', triggerX: 84, gateX: 102,
      waves: [['drone', 'drone', 'grunt', 'grunt'], ['gunner', 'gunner', 'drone', 'drone'], ['grunt', 'grunt', 'grunt', 'gunner', 'gunner']],
      pickups: [{ kind: 'laser', x: 78, z: -4.5 }, { kind: 'health', x: 93, z: 4 }, { kind: 'meat', x: 90, z: 2.5 }, { kind: 'meat', x: 95, z: -2.5 }],
    },
    {
      id: 'boss', triggerX: 120, gateX: 147,
      waves: [['boss']],
      pickups: [{ kind: 'health', x: 112, z: -4 }, { kind: 'spread', x: 112, z: 4 }, { kind: 'life', x: 115, z: 0 }],
    },
  ],
};

const ACROSS = 14;
/** Army training: run over the hurdles, climb the walls, then fight. */
export const BOOTCAMP: Level = {
  id: 'bootcamp',
  mounts: [], // training is done on foot
  length: 134,
  flagX: 115 + STAIRS_TO_FLAG,
  halfWidth: 7,
  spawnX: 3,
  boxes: [
    // Run: hurdles to jump, and walls to go around.
    { x: 13, z: 0, w: 0.8, d: ACROSS, h: 0.8, look: 'log' },
    { x: 18, z: 0, w: 0.8, d: ACROSS, h: 0.8, look: 'log' },
    { x: 24, z: -2.5, w: 1, d: 9, h: 2.4, look: 'ruin' },
    { x: 29, z: 2.5, w: 1, d: 9, h: 2.4, look: 'ruin' },
    { x: 35, z: 0, w: 0.8, d: ACROSS, h: 0.8, look: 'log' },
    // Climb: each one higher than the last.
    { x: 50, z: 0, w: 1.2, d: ACROSS, h: 2.6, look: 'ropes', climb: true },
    { x: 58, z: 0, w: 3, d: ACROSS, h: 3.2, look: 'net', climb: true },
    { x: 67, z: 0, w: 1.2, d: ACROSS, h: 3.8, look: 'ropes', climb: true },
    // Fight: cover.
    { x: 84, z: -3, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 87, z: 3, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 94, z: 0, w: 1, d: 5, h: 0.8, look: 'log' },
    ...stairs(115),
  ],
  zones: [
    { id: 'run', triggerX: 7, gateX: 42, finishX: 40, waves: [], pickups: [] },
    { id: 'climb', triggerX: 44, gateX: 75, finishX: 73, waves: [], pickups: [] },
    {
      id: 'fight', triggerX: 80, gateX: 109,
      waves: [['grunt', 'grunt'], ['grunt', 'gunner', 'grunt'], ['gunner', 'gunner', 'grunt', 'grunt']],
      pickups: [{ kind: 'health', x: 78, z: 4 }],
    },
  ],
};

export const LEVELS: Record<LevelId, Level> = { jungle: JUNGLE, bootcamp: BOOTCAMP };
/** Checks a choice coming from the network. */
export function levelIdOf(raw: unknown): LevelId { return raw === 'bootcamp' ? 'bootcamp' : 'jungle'; }
