import { createHmac } from 'node:crypto';
import type { VoiceServer, VoiceSignal, VoiceState } from '@sgmo/shared';
import type { GameEnv } from './env.ts';

const MAX_SDP = 6000;
const MAX_CANDIDATE = 1000;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

export const voiceStateOf = (raw: unknown): VoiceState => (raw === 'on' || raw === 'muted' ? raw : '');

/** Copies only the known fields, so nothing else can be sent to the other player. null = not a valid signal. */
export function voiceSignalOf(raw: unknown): VoiceSignal | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { t, call, sdp, candidate, mid, line } = raw as Record<string, unknown>;
  if (!text(call, 40)) return null;
  if (t === 'offer' || t === 'answer') return text(sdp, MAX_SDP) ? { t, call, sdp } : null;
  if (t !== 'ice' || !text(candidate, MAX_CANDIDATE)) return null;
  return { t, call, candidate, mid: text(mid, 40) ? mid : null, line: Number.isInteger(line) ? line as number : null };
}

/** STUN and TURN servers for one player. The TURN password expires (coturn's `use-auth-secret`), so the secret stays here. */
export function voiceServers(env: GameEnv, now = Date.now()): VoiceServer[] {
  const servers: VoiceServer[] = [];
  if (env.voiceStunUrls.length) servers.push({ urls: env.voiceStunUrls });
  if (env.voiceTurnUrls.length && env.voiceTurnSecret) {
    const username = `${Math.floor(now / 1000) + Math.ceil(env.sessionMaxMinutes * 60)}:sgmo`;
    servers.push({ urls: env.voiceTurnUrls, username, credential: createHmac('sha1', env.voiceTurnSecret).update(username).digest('base64') });
  }
  return servers;
}
