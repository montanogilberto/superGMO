import { createPublicKey, verify, type KeyObject } from 'node:crypto';

/** A player proven to be a smartloans_backend user. Never built from data the browser asserts. */
export interface Account { userId: number; name: string }

const ISSUER = 'smartloans';
const AUDIENCE = 'superGMO';
const TYPE = 'game_ticket';
const MAX_LIFETIME_SECONDS = 10 * 60;
const CLOCK_SKEW_SECONDS = 30;

/**
 * Verifies the short-lived "game ticket" proposed in docs/backend-integration.md: a JWT signed by
 * smartloans_backend with an Ed25519 private key. This server only holds the public key, so it can
 * check identities but not create them, and it never sees the session secret of the other GMO apps.
 */
export class TicketVerifier {
  private readonly key: KeyObject;

  constructor(publicKeyPem: string) {
    this.key = createPublicKey(publicKeyPem.replace(/\\n/g, '\n'));
    if (this.key.asymmetricKeyType !== 'ed25519') throw new Error('GAME_TICKET_PUBLIC_KEY must be an Ed25519 public key');
  }

  /** The account of a valid ticket, else null. */
  verify(ticket: string, nowMs: number = Date.now()): Account | null {
    const parts = ticket.split('.');
    if (parts.length !== 3) return null;
    const [head, body, signature] = parts as [string, string, string];
    try {
      const header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8')) as { alg?: unknown };
      if (header.alg !== 'EdDSA') return null;
      if (!verify(null, Buffer.from(`${head}.${body}`), this.key, Buffer.from(signature, 'base64url'))) return null;
      const c = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Record<string, unknown>;
      const now = nowMs / 1000;
      if (c.iss !== ISSUER || c.aud !== AUDIENCE || c.typ !== TYPE) return null;
      if (typeof c.exp !== 'number' || typeof c.iat !== 'number') return null;
      if (now > c.exp + CLOCK_SKEW_SECONDS || c.iat > now + CLOCK_SKEW_SECONDS || c.exp - c.iat > MAX_LIFETIME_SECONDS) return null;
      const userId = Number(c.sub);
      if (!Number.isSafeInteger(userId) || userId <= 0) return null;
      return { userId, name: typeof c.name === 'string' ? c.name : '' };
    } catch {
      return null;
    }
  }
}
