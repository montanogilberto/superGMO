import type { SeatReservation } from '@colyseus/sdk';
import type { ApiErrorCode, CharacterId, GameMode, LevelId, LoadoutId } from '@sgmo/shared';
import { GAME_SERVER_URL } from '../utils/appEnv';

export type ErrorCode = ApiErrorCode | 'NETWORK';
export class ApiError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) { super(code); this.code = code; }
}

async function post<T>(path: string, body: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(GAME_SERVER_URL + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(12_000),
    });
  } catch { throw new ApiError('NETWORK'); }
  const data = await res.json().catch(() => null) as (T & { error?: ErrorCode }) | null;
  if (!res.ok || !data) throw new ApiError(data?.error ?? 'SERVER_ERROR');
  return data;
}

export const createRoom = (name: string, solo: boolean, mode: GameMode, level: LevelId | 'map', character: CharacterId, loadout: LoadoutId) => post<SeatReservation>('/api/rooms', { name, solo, mode, level, character, loadout });
/** `invite` is the token of a link/QR or the typed code. */
export const redeemInvite = (invite: string, name: string, character: CharacterId, loadout: LoadoutId) => post<SeatReservation>('/api/invites/redeem', { invite, name, character, loadout });
