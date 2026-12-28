import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { parseProgress, type Progress } from '@sgmo/shared';

/**
 * Hands each player their campaign progress as a signed text that the browser keeps. Players can read it but not change it,
 * so worlds can't be unlocked by hand, and the game needs no database. Progress earned with an account only works with that account.
 */
export class ProgressVault {
  private readonly secret: Buffer;
  constructor(secret: string | null) { this.secret = secret ? Buffer.from(secret) : randomBytes(32); }

  private mac(body: string): Buffer { return createHmac('sha256', this.secret).update(body).digest(); }

  seal(progress: Progress, userId: number | null): string {
    const body = Buffer.from(JSON.stringify({ v: 1, u: userId, p: progress })).toString('base64url');
    return `${body}.${this.mac(body).toString('base64url')}`;
  }

  /** The progress inside, or null if this server did not sign it for this player. */
  open(token: unknown, userId: number | null): Progress | null {
    if (typeof token !== 'string' || token.length > 1500) return null;
    const [body, signature, extra] = token.split('.');
    if (!body || !signature || extra !== undefined) return null;
    const given = Buffer.from(signature, 'base64url');
    const right = this.mac(body);
    if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
    const data = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as { v?: unknown; u?: unknown; p?: unknown };
    return data.v === 1 && (data.u === null || data.u === userId) ? parseProgress(data.p) : null;
  }
}
