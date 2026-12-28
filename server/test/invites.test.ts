import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { InviteService } from '../src/InviteService.ts';
import { visitorKey } from '../src/RoomQuota.ts';
import { TicketVerifier } from '../src/identity.ts';

describe('InviteService', () => {
  const make = () => { let t = 1_000_000; const s = new InviteService(() => t); return { s, pass: (ms: number) => { t += ms; } }; };

  it('issues unguessable tokens and readable codes', () => {
    const { s } = make();
    const seen = new Set(Array.from({ length: 500 }, (_, i) => s.issue(`r${i}`, 1000).token));
    expect(seen.size).toBe(500);
    const i = s.issue('x', 1000);
    expect(i.token).toMatch(/^[\w-]{43}$/);
    expect(i.code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });

  it('reports an invitation as expired exactly when it stops opening', () => {
    const { s, pass } = make();
    const i = s.issue('r', 1000);
    pass(999);
    expect(s.hasExpired(i.code)).toBe(false);
    pass(1);
    expect(s.hasExpired(i.code)).toBe(true);
    expect(() => s.claim(i.token)).toThrow('INVITE_EXPIRED');
  });

  it('is single-use, by token and by code', () => {
    const { s } = make();
    const i = s.issue('r', 1000);
    const { grant, roomId } = s.claim(i.code.toLowerCase());
    expect(roomId).toBe('r');
    expect(() => s.claim(i.token)).toThrow('INVITE_USED');
    expect(s.consume('other', grant)).toBe(false);
    expect(s.consume('r', 'forged')).toBe(false);
    expect(s.consume('r', grant)).toBe(true);
    expect(s.consume('r', grant)).toBe(false);
    expect(() => s.claim(i.token)).toThrow('INVITE_USED');
  });

  it('expires, can be cancelled, and a new invite replaces the old one', () => {
    const { s, pass } = make();
    const a = s.issue('r', 1000);
    pass(1001);
    expect(() => s.claim(a.token)).toThrow('INVITE_EXPIRED');
    const b = s.issue('r', 1000);
    const c = s.issue('r', 1000);
    expect(() => s.claim(b.token)).toThrow('INVITE_CANCELLED');
    s.cancel('r');
    expect(() => s.claim(c.token)).toThrow('INVITE_CANCELLED');
    expect(() => s.claim('nope'.repeat(10))).toThrow('INVITE_INVALID');
  });

  it('a claim that never joins frees the invite, and its old grant stops working', () => {
    const { s, pass } = make();
    const i = s.issue('r', 60_000);
    const first = s.claim(i.token).grant;
    pass(15_001);
    const second = s.claim(i.token).grant;
    expect(s.consume('r', first)).toBe(false);
    expect(s.consume('r', second)).toBe(true);
  });
});

describe('visitorKey', () => {
  it('ignores ports and IPv4-in-IPv6, and groups an IPv6 network', () => {
    for (const ip of ['203.0.113.7', '203.0.113.7:4312', '::ffff:203.0.113.7']) expect(visitorKey(ip)).toBe('203.0.113.7');
    expect(visitorKey('2001:db8:1:2:aaaa::1')).toBe(visitorKey('2001:DB8:1:2::ffff'));
    expect(visitorKey('2001:db8:1:2::1')).not.toBe(visitorKey('2001:db8:1:3::1'));
    expect(visitorKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(visitorKey('::1')).toBe('0:0:0:0::/64');
  });
});

describe('TicketVerifier', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const verifier = new TicketVerifier(publicKey.export({ type: 'spki', format: 'pem' }) as string);
  const now = Math.floor(Date.now() / 1000);
  const good = { iss: 'smartloans', aud: 'superGMO', typ: 'game_ticket', sub: '42', name: 'Ana', iat: now, exp: now + 300 };
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const make = (claims: object, key = privateKey, alg = 'EdDSA') => {
    const data = `${b64({ alg, typ: 'JWT' })}.${b64(claims)}`;
    return `${data}.${sign(null, Buffer.from(data), key).toString('base64url')}`;
  };

  it('accepts a genuine ticket', () => { expect(verifier.verify(make(good))).toEqual({ userId: 42, name: 'Ana' }); });

  it('rejects forged, altered, expired and foreign tokens', () => {
    const [h, , s] = make(good).split('.');
    expect(verifier.verify(`${h}.${b64({ ...good, sub: '1' })}.${s}`)).toBeNull();
    expect(verifier.verify(make(good, generateKeyPairSync('ed25519').privateKey))).toBeNull();
    expect(verifier.verify(make(good, privateKey, 'none'))).toBeNull();
    expect(verifier.verify(make({ ...good, exp: now - 60, iat: now - 300 }))).toBeNull();
    expect(verifier.verify(make({ ...good, exp: now + 86400 }))).toBeNull();
    expect(verifier.verify(make({ ...good, typ: 'access' }))).toBeNull();
    expect(verifier.verify(make({ ...good, aud: 'other' }))).toBeNull();
    expect(verifier.verify('garbage')).toBeNull();
  });
});
