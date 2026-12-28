import { createHash, randomBytes, randomInt } from 'node:crypto';
import { CODE_ALPHABET, CODE_LENGTH, type ApiErrorCode } from '@sgmo/shared';

type Status = 'open' | 'held' | 'used' | 'cancelled';
interface Invite {
  roomId: string; tokenHash: string; code: string; expiresAt: number; status: Status;
  grant: string | null; heldUntil: number;
}

export class InviteError extends Error {
  readonly code: ApiErrorCode;
  constructor(code: ApiErrorCode) { super(code); this.code = code; }
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
/** How long a finished invite is remembered, to answer "expired"/"used" instead of "invalid". */
const TOMBSTONE_MS = 30 * 60_000;
/** Time a redeemed invite waits for the guest's socket before it can be used again. */
const HOLD_MS = 15_000;

/**
 * Single-use invitations. A 256-bit token travels in the QR/link and a 6-character code can be typed;
 * both open the same invite. Only the token's hash is kept in memory.
 *
 * Flow: issue -> claim (HTTP, returns a one-time grant) -> consume (socket join). An invite is
 * burnt only by a real join, so a guest whose connection fails half-way can scan again.
 */
export class InviteService {
  private readonly byToken = new Map<string, Invite>();
  private readonly byCode = new Map<string, Invite>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) { this.now = now; }

  issue(roomId: string, ttlMs: number): { token: string; code: string; ttlMs: number } {
    this.cancel(roomId);
    this.purge();
    const token = randomBytes(32).toString('base64url');
    let code: string;
    do { code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(''); } while (this.byCode.has(code));
    const invite: Invite = { roomId, tokenHash: sha256(token), code, expiresAt: this.now() + ttlMs, status: 'open', grant: null, heldUntil: 0 };
    this.byToken.set(invite.tokenHash, invite);
    this.byCode.set(code, invite);
    return { token, code, ttlMs };
  }

  /** Accepts a link token or a typed code. Throws InviteError when it can't be used. */
  claim(credential: string): { roomId: string; grant: string } {
    const invite = credential.length === CODE_LENGTH
      ? this.byCode.get(credential.toUpperCase())
      : this.byToken.get(sha256(credential));
    if (!invite) throw new InviteError('INVITE_INVALID');
    if (invite.status === 'used') throw new InviteError('INVITE_USED');
    if (invite.status === 'cancelled') throw new InviteError('INVITE_CANCELLED');
    if (this.now() >= invite.expiresAt) throw new InviteError('INVITE_EXPIRED');
    if (invite.status === 'held' && this.now() < invite.heldUntil) throw new InviteError('INVITE_USED');
    invite.status = 'held';
    invite.heldUntil = this.now() + HOLD_MS;
    invite.grant = randomBytes(24).toString('base64url');
    return { roomId: invite.roomId, grant: invite.grant };
  }

  /** Burns the invite when the grant holder joins. False for anything but the current grant. */
  consume(roomId: string, grant: unknown): boolean {
    if (typeof grant !== 'string') return false;
    for (const invite of this.byToken.values()) {
      if (invite.roomId !== roomId || invite.status !== 'held' || invite.grant !== grant) continue;
      invite.status = 'used';
      invite.grant = null;
      return true;
    }
    return false;
  }

  /** Puts a claimed invite back when the seat could not be reserved. */
  release(grant: string): void {
    for (const invite of this.byToken.values()) {
      if (invite.status === 'held' && invite.grant === grant) { invite.status = 'open'; invite.grant = null; }
    }
  }

  /** The room asks this instead of timing the invite itself, so "expired" on the host's screen means it no longer opens. */
  hasExpired(code: string): boolean {
    const invite = this.byCode.get(code);
    return !invite || this.now() >= invite.expiresAt;
  }

  cancel(roomId: string): void {
    for (const invite of this.byToken.values()) {
      if (invite.roomId === roomId && invite.status !== 'used') { invite.status = 'cancelled'; invite.grant = null; }
    }
  }

  private purge(): void {
    for (const [hash, invite] of this.byToken) {
      if (this.now() < invite.expiresAt + TOMBSTONE_MS) continue;
      this.byToken.delete(hash);
      if (this.byCode.get(invite.code) === invite) this.byCode.delete(invite.code);
    }
  }
}
