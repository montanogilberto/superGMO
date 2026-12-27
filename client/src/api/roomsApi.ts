import type { SeatReservation } from '@colyseus/sdk';
import type { ApiErrorCode, CharacterId, GameMode, Mission } from '@sgmo/shared';
import { GAME_SERVER_URL } from '../utils/appEnv';
import { campaign, setProgressAside } from '../utils/progress';

export type ErrorCode = ApiErrorCode | 'NETWORK';
export class ApiError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode) { super(code); this.code = code; }
}

/** Every seat request carries the player's own campaign. */
async function seat(path: string, body: object): Promise<SeatReservation> {
  const { token } = campaign.get();
  try {
    return await post<SeatReservation>(path, { ...body, ...(token && { progress: token }) });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'PROGRESS_INVALID') setProgressAside();
    throw e;
  }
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

/** Without a mission, the match starts where this player left off. */
export const createRoom = (name: string, solo: boolean, mode: GameMode, character: CharacterId, mission?: Mission) => seat('/api/rooms', { name, solo, mode, character, ...(mission && { mission }) });
/** `invite` is the token of a link/QR or the typed code. */
export const redeemInvite = (invite: string, name: string, character: CharacterId) => seat('/api/invites/redeem', { invite, name, character });
