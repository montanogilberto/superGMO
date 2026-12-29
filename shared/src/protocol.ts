import type { InputWire } from './movement.ts';
import type { CharacterId } from './characters.ts';
import type { LoadoutId, WeaponId } from './config.ts';
import type { VoiceState } from './state.ts';

/** One-off things that happened in a tick; state that persists lives in GameState. */
export type Fx =
  /** Projectile fired. owner: 0/1 player slot, -1 enemy. Clients fly it locally until its `end`. */
  | { t: 'shot'; id: number; owner: number; w: WeaponId | 'enemy'; x: number; y: number; z: number; vx: number; vy: number; vz: number; ttl: number; /** Drawn as leaving the cannon of the monster that fires it. */ cannon?: true }
  | { t: 'end'; id: number; x: number; y: number; z: number; hit: 'enemy' | 'player' | 'wall' }
  /** `id`: the grenade that exploded, if it was one. */
  | { t: 'boom'; x: number; y: number; z: number; size: number; id?: number }
  /** Grenade thrown. Clients fly it with `stepGrenade` until its `boom`. */
  | { t: 'grenade'; id: number; owner: number; x: number; y: number; z: number; vx: number; vy: number; vz: number }
  /** `shoulder` mode: a player's shot or grenade did damage. */
  | { t: 'hit'; slot: number; head: boolean; kill: boolean }
  | { t: 'wave'; x: number; z: number; speed: number; max: number }
  | { t: 'hurt'; slot: number }
  /** Someone climbed on a T-Rex (`on`) or got off. */
  | { t: 'ride'; slot: number; on: boolean }
  /** The T-Rex ridden by `slot` was hit. */
  | { t: 'mountHurt'; slot: number }
  /** A T-Rex died. */
  | { t: 'mountDown'; x: number; y: number; z: number }
  | { t: 'pickup'; slot: number; kind: string }
  | { t: 'bonus'; key: 'teamwork' | 'revive' | 'fullSquad' | 'zone' | 'stage' | 'flag'; points: number };

export interface ClientMessages {
  in: InputWire;
  ready: boolean;
  character: CharacterId;
  loadout: LoadoutId;
  start: null;
  rematch: null;
  /** From the result screen to the world map. */
  map: null;
  /** I have finished the video on screen, or want to skip it. It ends when every player says so. */
  skip: null;
  latency: number;
  'invite:new': null;
  'invite:cancel': null;
  cancel: null;
  voice: VoiceState;
  'voice:signal': VoiceSignal;
}

/**
 * What two browsers tell each other to open a direct audio connection (WebRTC). The server only passes it on.
 * `call` identifies one attempt, so leftovers of an earlier one are ignored.
 */
export type VoiceSignal =
  | { t: 'offer' | 'answer'; call: string; sdp: string }
  | { t: 'ice'; call: string; candidate: string; mid: string | null; line: number | null };

/** Sent as `voice:servers` to a player who turns voice on: helpers for finding a route to the other browser. */
export interface VoiceServer { urls: string[]; username?: string; credential?: string }

/** Sent to the host only. `ttlMs` is relative, so client clock skew doesn't matter. */
export type InviteMessage =
  | { status: 'open'; token: string; code: string; ttlMs: number; baseUrl: string | null }
  | { status: 'cancelled' | 'expired' | 'used' };

/** WebSocket close codes used by the game (application range). */
export const CLOSE = { hostCancelled: 4300, sessionExpired: 4301, hostLeft: 4302 } as const;

export type ApiErrorCode = 'INVITE_INVALID' | 'INVITE_EXPIRED' | 'INVITE_USED' | 'INVITE_CANCELLED' | 'ROOM_FULL' | 'ROOM_GONE' | 'RATE_LIMITED' | 'SERVER_BUSY' | 'TOO_MANY_ROOMS' | 'AUTH_REQUIRED' | 'AUTH_INVALID' | 'BAD_REQUEST' | 'SERVER_ERROR';
