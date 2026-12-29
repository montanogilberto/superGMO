import type { EnemyKind, PickupKind } from './config.ts';

export type WorldId = 'jungle' | 'beach' | 'city' | 'desert' | 'snow' | 'volcano' | 'factory' | 'ocean' | 'alien' | 'space';
/** What both players are playing. `level` counts from 1. */
export interface Mission { world: WorldId; level: number }

/** Rectangle on the ground: centre and full size. */
export interface Area { x: number; z: number; w: number; d: number }

/** Solid box standing on the ground, `h` high. `look` is a shape; each world dresses it in its own way. */
export interface Box extends Area { h: number; look: 'crate' | 'ruin' | 'log' | 'ropes' | 'net' | 'step';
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

/** Dangerous ground. Everything here is fixed or follows the synchronized tick, so nothing needs to be sent. */
export type Hazard =
  /** Always there: slows whoever walks in it and may burn. Jumping over it is safe. */
  | Area & { type: 'pool'; look: string; /** Per second. */ damage: number; /** Speed factor, 0..1. */ slow: number }
  /** Moves whoever is inside. `air`: also while jumping. */
  | Area & { type: 'push'; look: string; vx: number; vz: number; air: boolean }
  /** Fires every `period` seconds, after `warn` seconds of warning, during `active` seconds. */
  | Area & { type: 'pulse'; look: string; damage: number; period: number; warn: number; active: number; /** Seconds. */ phase: number };

/** Things that fall near the players while a zone is active. The ground is marked for `delay` seconds first. */
export interface Strike { look: string; damage: number; radius: number; every: number; delay: number }

export interface Level {
  /** `world-number`, for example `jungle-1`, or `bootcamp`. */
  id: string;
  length: number;
  halfWidth: number;
  spawnX: number;
  /** The flagpole, in the middle of the path. */
  flagX: number;
  /** Multiplies the pull downwards: below 1, jumps are higher and longer. */
  gravity: number;
  /** Multiplies enemy health; damage grows more slowly. */
  threat: number;
  boxes: Box[];
  zones: Zone[];
  hazards: Hazard[];
  strike: Strike | null;
  /** Where each T-Rex waits, in pairs: a player alone finds only the first of each pair. */
  mounts: { x: number; z: number }[];
}
