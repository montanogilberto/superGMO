import { generateKeyPairSync } from 'node:crypto';
import { createServer, type AddressInfo } from 'node:net';
import { afterAll, beforeAll, expect } from 'vitest';
import { Client, type Room } from '@colyseus/sdk';
import { playedLevel, type Fx, type GameState, type InviteMessage, type ProgressMessage, type WorldId } from '@sgmo/shared';
import { createApp } from '../src/app.ts';
import type { GameEnv } from '../src/env.ts';
import { ProgressVault } from '../src/ProgressVault.ts';

/** Real server, real HTTP, real WebSockets. */
// A port the system says is free, so test files can run in parallel.
const PORT = await new Promise<number>((resolve) => {
  const probe = createServer().listen(0, () => { const { port } = probe.address() as AddressInfo; probe.close(() => resolve(port)); });
});
export const URL_ = `http://127.0.0.1:${PORT}`;
export const keys = generateKeyPairSync('ed25519');
export const env: GameEnv = {
  publicUrl: null, inviteTtlSeconds: 2, reconnectSeconds: 3, lobbyReconnectSeconds: 3, resumeSeconds: 0.3, loadSeconds: 5, progressSecret: 'only-for-automated-tests',
  lobbyMaxMinutes: 5, sessionMaxMinutes: 10, maxRooms: 50, maxRoomsPerIp: 50, createLimit: 1000, redeemLimit: 1000,
  ticketPublicKey: keys.publicKey.export({ type: 'spki', format: 'pem' }) as string, allowGuests: true, startZone: 0, story: false,
  voiceStunUrls: ['stun:stun.test:3478'], voiceTurnUrls: ['turn:turn.test:3478'], voiceTurnSecret: 'only-for-tests',
};
const server = createApp({ env, trustProxy: 1 });
beforeAll(async () => { await server.listen(PORT); });
afterAll(async () => { await server.gracefullyShutdown(false); });

export type GRoom = Room<unknown, GameState>;
export type Open = Extract<InviteMessage, { status: 'open' }>;
export const post = async (path: string, body: object, headers: Record<string, string> = {}) => {
  const res = await fetch(URL_ + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() as any };
};
export const until = async (cond: () => boolean, ms = 5000, what = cond.toString()) => {
  const end = Date.now() + ms;
  while (!cond()) { if (Date.now() > end) throw new Error(`timeout: ${what}`); await new Promise((r) => setTimeout(r, 15)); }
};
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function connect(reservation: unknown) {
  const room = await new Client(URL_).consumeSeatReservation(reservation as never) as unknown as GRoom;
  room.reconnection.minUptime = 0;
  const p = { room, invites: [] as InviteMessage[], fx: [] as Fx[], rewards: [] as ProgressMessage[], closed: 0, autoLoad: true };
  // Like the real client: says so when the level is on screen.
  const loaded = () => { if (room.state?.phase === 'loading' && p.autoLoad) room.send('loaded', playedLevel(room.state)!.id); };
  room.onStateChange(loaded);
  room.onMessage('progress', (m: ProgressMessage) => p.rewards.push(m));
  room.onMessage('invite', (m: InviteMessage) => p.invites.push(m));
  room.onMessage('fx', (f: Fx[]) => p.fx.push(...f));
  room.onLeave((code) => { p.closed = code; });
  await until(() => room.state?.players?.size > 0);
  return p;
}
/** Signed progress of a player who has won these levels. */
export const progressToken = (cleared: Partial<Record<WorldId, number>>) => new ProgressVault(env.progressSecret).seal({ cleared, xp: 0 }, null);

export async function host(headers = {}, body = {}) {
  const res = await post('/api/rooms', { name: 'Host', ...body }, headers);
  expect(res.status).toBe(201);
  const p = await connect(res.body);
  await until(() => p.invites.length > 0);
  return { ...p, invite: p.invites[0] as Open, p };
}
export async function pair(hostBody = {}, guestBody = {}) {
  const h = await host({}, hostBody);
  const res = await post('/api/invites/redeem', { invite: h.invite.token, name: 'Guest', ...guestBody });
  expect(res.status).toBe(200);
  const g = await connect(res.body);
  await until(() => h.room.state.players.size === 2);
  return { h, g };
}
export async function playing(hostBody = {}, guestBody = {}) {
  const { h, g } = await pair(hostBody, guestBody);
  h.room.send('ready', true); g.room.send('ready', true);
  await until(() => [...h.room.state.players.values()].every((p) => p.ready));
  h.room.send('start');
  await until(() => h.room.state.phase === 'playing' && g.room.state.phase === 'playing');
  return { h, g };
}
/** Closes the socket without Colyseus' LEAVE message: the server must treat it as a drop. */
export const cut = (room: GRoom) => { (room.connection as any).transport.ws.close(); };

