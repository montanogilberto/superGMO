import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${name} must be a non-negative number, got "${raw}"`);
  return n;
}

const list = (raw: string): string[] => raw.split(',').map((s) => s.trim()).filter(Boolean);

export interface GameEnv {
  /** Public origin used in invitation links. null = the origin the host opened the game from. */
  publicUrl: string | null;
  inviteTtlSeconds: number;
  /** Reconnection window during a match. */
  reconnectSeconds: number;
  /** Longer in the lobby: sharing the link sends mobile browsers to the background. */
  lobbyReconnectSeconds: number;
  resumeSeconds: number;
  /** Longest wait for both screens to show the level. */
  loadSeconds: number;
  lobbyMaxMinutes: number;
  sessionMaxMinutes: number;
  maxRooms: number;
  /** Rooms one IP may keep open at the same time. */
  maxRoomsPerIp: number;
  /** Requests per minute and IP. */
  createLimit: number;
  redeemLimit: number;
  /** Ed25519 public key (PEM) of the tickets issued by smartloans_backend. null = accounts disabled. */
  ticketPublicKey: string | null;
  /** Signs campaign progress. null = a new one on every start, which discards everybody's progress. */
  progressSecret: string | null;
  /** Testing aid: index of the zone where matches begin (past the last one = the last one). Infinity = the flag. */
  startZone: number;
  /** Show the videos between stages and the cutscenes. Off: straight to the action. */
  story: boolean;
  /** Voice chat. STUN tells a browser its public address; TURN carries the audio when no direct route exists. */
  voiceStunUrls: string[];
  voiceTurnUrls: string[];
  /** Shared with the TURN server. Never sent to browsers. */
  voiceTurnSecret: string | null;
  /** When false, every player needs a valid ticket. */
  allowGuests: boolean;
}

/** For development (`npm run dev`): a random secret made on the first run and kept in a file outside Git, so restarts do not lose progress. */
function secretFrom(file: string | undefined): string | null {
  if (!file) return null;
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('base64url'), { mode: 0o600 });
  return readFileSync(file, 'utf8').trim();
}

export function loadEnv(): GameEnv {
  const url = process.env.PUBLIC_URL?.trim();
  const ticketPublicKey = process.env.GAME_TICKET_PUBLIC_KEY?.trim() || null;
  const allowGuests = process.env.ALLOW_GUESTS !== 'false';
  if (!allowGuests && !ticketPublicKey) throw new Error('ALLOW_GUESTS=false needs GAME_TICKET_PUBLIC_KEY');
  const voiceTurnUrls = list(process.env.VOICE_TURN_URLS ?? '');
  const voiceTurnSecret = process.env.VOICE_TURN_SECRET?.trim() || null;
  if (voiceTurnUrls.length && !voiceTurnSecret) throw new Error('VOICE_TURN_URLS needs VOICE_TURN_SECRET');
  const progressSecret = process.env.PROGRESS_SECRET?.trim() || secretFrom(process.env.PROGRESS_SECRET_FILE);
  if (progressSecret && progressSecret.length < 16) throw new Error('PROGRESS_SECRET needs at least 16 characters');
  return {
    publicUrl: url ? new URL(url).origin : null,
    inviteTtlSeconds: num('INVITE_TTL_SECONDS', 600),
    reconnectSeconds: num('RECONNECT_SECONDS', 60),
    lobbyReconnectSeconds: num('LOBBY_RECONNECT_SECONDS', 180),
    resumeSeconds: num('RESUME_SECONDS', 3),
    loadSeconds: num('LOAD_SECONDS', 40),
    lobbyMaxMinutes: num('LOBBY_MAX_MINUTES', 30),
    sessionMaxMinutes: num('SESSION_MAX_MINUTES', 120),
    maxRooms: num('MAX_ROOMS', 200),
    maxRoomsPerIp: num('MAX_ROOMS_PER_IP', 10),
    createLimit: num('CREATE_LIMIT_PER_MINUTE', 10),
    redeemLimit: num('REDEEM_LIMIT_PER_MINUTE', 15),
    ticketPublicKey,
    voiceStunUrls: list(process.env.VOICE_STUN_URLS ?? 'stun:stun.l.google.com:19302'),
    voiceTurnUrls,
    voiceTurnSecret,
    progressSecret,
    story: process.env.STORY !== 'off',
    startZone: process.env.DEBUG_START_ZONE === 'flag' ? Infinity : Math.floor(num('DEBUG_START_ZONE', 0)),
    allowGuests,
  };
}
