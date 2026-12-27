import type { InputWire } from './movement.ts';
import type { CharacterId } from './characters.ts';
import type { WeaponId } from './config.ts';
import type { Mission } from './level.ts';
import type { Reward } from './progress.ts';

/** One-off things that happened in a tick; state that persists lives in GameState. */
export type Fx =
  /** Projectile fired. owner: 0/1 player slot, -1 enemy. Clients fly it locally until its `end`. */
  | { t: 'shot'; id: number; owner: number; w: WeaponId | 'enemy'; x: number; y: number; z: number; vx: number; vy: number; vz: number; ttl: number }
  | { t: 'end'; id: number; x: number; y: number; z: number; hit: 'enemy' | 'player' | 'wall' }
  /** `id`: the grenade that exploded, if it was one. */
  | { t: 'boom'; x: number; y: number; z: number; size: number; id?: number }
  /** Grenade thrown. Clients fly it with `stepGrenade` until its `boom`. */
  | { t: 'grenade'; id: number; owner: number; x: number; y: number; z: number; vx: number; vy: number; vz: number }
  /** `shoulder` mode: a player's shot or grenade did damage. */
  | { t: 'hit'; slot: number; head: boolean; kill: boolean }
  | { t: 'wave'; x: number; z: number; speed: number; max: number }
  /** The ground is marked now and blows up after `delay` seconds. */
  | { t: 'blast'; x: number; z: number; r: number; delay: number; look: string }
  | { t: 'hurt'; slot: number }
  | { t: 'pickup'; slot: number; kind: string }
  | { t: 'bonus'; key: 'teamwork' | 'revive' | 'fullSquad' | 'zone'; points: number };

export interface ClientMessages {
  in: InputWire;
  ready: boolean;
  character: CharacterId;
  start: null;
  rematch: null;
  /** Host, in the lobby: which level to play. */
  mission: Mission;
  /** Host, after a victory: play the level that follows. */
  next: null;
  /** The level (`Level.id`) is on this player's screen. */
  loaded: string;
  /** Skip the scene on screen. It takes the vote of every player. */
  skip: null;
  latency: number;
  'invite:new': null;
  'invite:cancel': null;
  cancel: null;
}

/** Sent to the host only. `ttlMs` is relative, so client clock skew doesn't matter. */
export type InviteMessage =
  | { status: 'open'; token: string; code: string; ttlMs: number; baseUrl: string | null }
  | { status: 'cancelled' | 'expired' | 'used' };

/** Sent to each player after a victory. `token` is the signed progress to keep and present next time. */
export interface ProgressMessage { token: string; reward: Reward }

/** WebSocket close codes used by the game (application range). */
export const CLOSE = { hostCancelled: 4300, sessionExpired: 4301, hostLeft: 4302 } as const;

export type ApiErrorCode = 'INVITE_INVALID' | 'INVITE_EXPIRED' | 'INVITE_USED' | 'INVITE_CANCELLED' | 'ROOM_FULL' | 'ROOM_GONE' | 'RATE_LIMITED' | 'SERVER_BUSY' | 'TOO_MANY_ROOMS' | 'LEVEL_LOCKED' | 'PROGRESS_INVALID' | 'AUTH_REQUIRED' | 'AUTH_INVALID' | 'BAD_REQUEST' | 'SERVER_ERROR';
