import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Client } from '@colyseus/sdk';
import { CLOSE } from '@sgmo/shared';
import { URL_, connect, cut, env, host, keys, pair, playing, post, sleep, until, type GRoom, type Open } from './harness.ts';

describe('rooms and invitations', () => {
  it('puts both players in the same room, by link token or typed code', async () => {
    const { h, g } = await pair();
    expect(g.room.roomId).toBe(h.room.roomId);
    expect([...h.room.state.players.values()].map((p) => [p.slot, p.name, p.host])).toEqual([[0, 'Host', true], [1, 'Guest', false]]);
    const h2 = await host();
    expect((await post('/api/invites/redeem', { invite: h2.invite.code })).status).toBe(200);
  });

  it('never lets a third player in', async () => {
    const { h, g } = await pair();
    expect((await post('/api/invites/redeem', { invite: h.invite.token })).body.error).toBe('INVITE_USED');
    expect((await post('/api/invites/redeem', { invite: h.invite.code })).body.error).toBe('INVITE_USED');
    // Colyseus' public matchmaking, with the room id a member could leak:
    for (const path of [`joinById/${h.room.roomId}`, 'join/coop', 'joinOrCreate/coop', 'create/coop']) {
      expect((await post(`/matchmake/${path}`, {})).status).toBeGreaterThanOrEqual(400);
    }
    expect(h.room.state.players.size).toBe(2);
    expect(g.closed).toBe(0);
  });

  it('two people scanning at once: only one gets in', async () => {
    const h = await host();
    const all = await Promise.all([1, 2, 3, 4].map(() => post('/api/invites/redeem', { invite: h.invite.token })));
    expect(all.filter((r) => r.status === 200)).toHaveLength(1);
  });

  it('expired and cancelled invitations are refused and the host is told', async () => {
    const h = await host();
    await until(() => h.p.invites.some((i) => i.status === 'expired'), 4000);
    expect(await post('/api/invites/redeem', { invite: h.invite.token })).toMatchObject({ status: 410, body: { error: 'INVITE_EXPIRED' } });
    h.room.send('invite:new');
    await until(() => h.p.invites.at(-1)!.status === 'open');
    const second = h.p.invites.at(-1) as Open;
    h.room.send('invite:cancel');
    await until(() => h.p.invites.at(-1)!.status === 'cancelled');
    expect((await post('/api/invites/redeem', { invite: second.token })).body.error).toBe('INVITE_CANCELLED');
  });

  it('never puts invitation secrets in the synchronized state', async () => {
    const h = await host();
    const json = JSON.stringify(h.room.state);
    expect(json).not.toContain(h.invite.token);
    expect(json).not.toContain(h.invite.code);
  });

  it('one visitor cannot take every room, and closing one frees the place', async () => {
    const from = (ip: string) => post('/api/rooms', {}, { 'X-Forwarded-For': ip });
    env.maxRoomsPerIp = 2;
    try {
      const all = await Promise.all([1, 2, 3, 4].map(() => from('203.0.113.7')));
      expect(all.map((r) => r.status).sort()).toEqual([201, 201, 429, 429]);
      expect(all.find((r) => r.status === 429)!.body.error).toBe('TOO_MANY_ROOMS');
      expect((await from('203.0.113.8')).status).toBe(201);
      const p = await connect(all.find((r) => r.status === 201)!.body);
      p.room.send('cancel');
      await until(() => p.closed !== 0);
      await sleep(100);
      expect((await from('203.0.113.7')).status).toBe(201);
    } finally { env.maxRoomsPerIp = 50; }
  });

  it('starts only when both are ready and only by the host', async () => {
    const { h, g } = await pair();
    h.room.send('ready', true); h.room.send('start');
    await sleep(200);
    expect(h.room.state.phase).toBe('lobby');
    g.room.send('ready', true); g.room.send('start');
    await sleep(200);
    expect(h.room.state.phase).toBe('lobby');
    h.room.send('start');
    await until(() => g.room.state.phase === 'playing');
  });

  it('cancelling the session disconnects the guest with a reason', async () => {
    const { h, g } = await pair();
    h.room.send('cancel');
    await until(() => g.closed !== 0);
    expect(g.closed).toBe(CLOSE.hostCancelled);
  });

  it('a guest leaving the lobby frees the seat with a new invitation', async () => {
    const { h, g } = await pair();
    await g.room.leave();
    await until(() => h.room.state.players.size === 1 && h.p.invites.at(-1)!.status === 'open');
    expect((h.p.invites.at(-1) as Open).token).not.toBe(h.invite.token);
  });
});

describe('identity', () => {
  const ticket = (sub: string, key = keys.privateKey) => {
    const now = Math.floor(Date.now() / 1000);
    const b = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const data = `${b({ alg: 'EdDSA' })}.${b({ iss: 'smartloans', aud: 'superGMO', typ: 'game_ticket', sub, name: 'Ana', iat: now, exp: now + 60 })}`;
    return { Authorization: `Bearer ${data}.${sign(null, Buffer.from(data), key).toString('base64url')}` };
  };

  it('uses the name signed by the backend, not the one the browser sends', async () => {
    const h = await host(ticket('7'));
    expect([...h.room.state.players.values()][0]!.name).toBe('Ana');
    expect(JSON.stringify(h.room.state)).not.toContain('userId');
  });

  it('refuses a forged ticket instead of downgrading to guest', async () => {
    const res = await post('/api/rooms', {}, ticket('7', generateKeyPairSync('ed25519').privateKey));
    expect(res).toMatchObject({ status: 401, body: { error: 'AUTH_INVALID' } });
  });

  it('ignores an account sent in the request body', async () => {
    const res = await post('/api/rooms', { name: 'X', account: { userId: 1, name: 'Admin' } });
    const p = await connect(res.body);
    expect([...p.room.state.players.values()][0]!.name).toBe('X');
  });
});

describe('match over the network', () => {
  it('runs at the nominal tick rate', async () => {
    const { h } = await playing();
    const t0 = performance.now();
    const k0 = h.room.state.tick;
    await sleep(2000);
    const rate = (h.room.state.tick - k0) / ((performance.now() - t0) / 1000);
    expect(rate).toBeGreaterThan(28);
    expect(rate).toBeLessThan(32);
  });

  it('both move and shoot at once and see the same world', async () => {
    const { h, g } = await playing();
    let seq = 0;
    for (let i = 0; i < 30; i++) {
      seq++;
      h.room.send('in', [seq, 100, 0, 4, 0]);
      g.room.send('in', [seq, 0, 100, 4, 0]);
      await sleep(33);
    }
    await sleep(150);
    const view = (r: GRoom) => [...r.state.players.values()].map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2) }));
    expect(view(h.room)).toEqual(view(g.room));
    expect(view(h.room)[0]!.x).toBeGreaterThan(7);
    expect(view(h.room)[1]!.z).toBeGreaterThan(4);
    for (const side of [h.p, g]) for (const owner of [0, 1]) expect(side.fx.some((f) => f.t === 'shot' && f.owner === owner)).toBe(true);
  });

  it('a client cannot write health, score or positions', async () => {
    const { h, g } = await playing();
    for (const type of ['hp', 'state', 'score', 'damage', 'position']) g.room.send(type, { hp: 999, score: 1e6, x: 140 });
    (g.room.state as any).score = 999999;
    await sleep(200);
    expect(h.room.state.score).toBe(0);
    expect([...h.room.state.players.values()][1]!.x).toBeLessThan(5);
  });

  it('a lost connection pauses the match, and reconnecting restores it', async () => {
    const { h, g } = await playing();
    for (let i = 1; i <= 15; i++) { g.room.send('in', [i, 100, 0, 0, null]); await sleep(33); }
    const id = g.room.sessionId;
    g.room.reconnection.enabled = false;
    const token = g.room.reconnectionToken;
    cut(g.room);
    await until(() => h.room.state.phase === 'suspended');
    expect(h.room.state.players.get(id)!.connection).toBe('RECONNECTING');
    expect(h.room.state.countdown).toBeGreaterThan(1);
    const x = h.room.state.players.get(id)!.x;
    // Like a page reload: a brand-new client holding only the reconnection token.
    const back = await new Client(URL_).reconnect(token) as unknown as GRoom;
    await until(() => back.state?.phase === 'playing');
    expect(back.sessionId).toBe(id);
    expect(back.state.players.get(id)).toMatchObject({ connection: 'CONNECTED' });
    expect(back.state.players.get(id)!.x).toBeCloseTo(x, 3);
    const last = back.state.players.get(id)!.lastSeq;
    back.send('in', [last + 1, 100, 0, 0, null]);
    await until(() => h.room.state.players.get(id)!.lastSeq > last);
  });

  it('the SDK reconnects by itself after a network cut', async () => {
    const { h, g } = await playing();
    cut(g.room);
    await until(() => h.room.state.phase === 'suspended');
    await until(() => h.room.state.phase === 'playing' && g.room.state.phase === 'playing', 6000);
  });

  it('if the player never returns, the teammate continues alone', async () => {
    const { h, g } = await playing();
    g.room.reconnection.enabled = false;
    cut(h.room);
    h.room.reconnection.enabled = false;
    await until(() => g.room.state.phase === 'suspended');
    await until(() => g.room.state.phase === 'playing', 6000);
    expect(g.room.state.players.size).toBe(1);
    expect([...g.room.state.players.values()][0]!.host).toBe(true);
  });
});
