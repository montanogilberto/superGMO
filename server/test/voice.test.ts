import { createHmac } from 'node:crypto';
import { Client } from '@colyseus/sdk';
import type { VoiceServer, VoiceSignal, VoiceState } from '@sgmo/shared';
import { describe, expect, it } from 'vitest';
import { voiceSignalOf } from '../src/voice.ts';
import { URL_, cut, env, pair, sleep, until, type GRoom } from './harness.ts';

const listen = (room: GRoom) => {
  const got = { signals: [] as VoiceSignal[], servers: [] as VoiceServer[][] };
  room.onMessage('voice:signal', (s: VoiceSignal) => got.signals.push(s));
  room.onMessage('voice:servers', (s: VoiceServer[]) => got.servers.push(s));
  return got;
};
const voices = (r: GRoom) => [...r.state.players.values()].map((p) => p.voice as VoiceState);
const offer: VoiceSignal = { t: 'offer', call: 'c1', sdp: 'v=0\r\n'.padEnd(5500, 'a') };

describe('voice chat', () => {
  it('passes a full-size offer to the teammate only once both turned voice on', async () => {
    const { h, g } = await pair();
    const [hg, gg] = [listen(h.room), listen(g.room)];
    h.room.send('voice:signal', offer);
    h.room.send('voice', 'on');
    h.room.send('voice:signal', offer);
    await until(() => voices(g.room)[0] === 'on');
    await sleep(100);
    expect(gg.signals).toEqual([]);
    g.room.send('voice', 'muted');
    await until(() => voices(h.room)[1] === 'muted');
    h.room.send('voice:signal', { ...offer, extra: 'x' });
    await until(() => gg.signals.length === 1);
    expect(gg.signals).toEqual([offer]);
    expect(hg.signals).toEqual([]);
    expect(h.p.closed + g.closed).toBe(0);
    h.room.send('voice', '');
    await until(() => voices(g.room)[0] === '');
  });

  it('gives each player temporary TURN credentials, never the secret', async () => {
    const { h } = await pair();
    const got = listen(h.room);
    h.room.send('voice', 'on');
    h.room.send('voice', 'muted');
    await until(() => voices(h.room)[0] === 'muted');
    expect(got.servers).toHaveLength(1);
    const [stun, turn] = got.servers[0]!;
    expect(stun).toEqual({ urls: env.voiceStunUrls });
    expect(Number(turn!.username!.split(':')[0])).toBeGreaterThan(Date.now() / 1000);
    expect(turn!.credential).toBe(createHmac('sha1', env.voiceTurnSecret!).update(turn!.username!).digest('base64'));
    expect(JSON.stringify(got.servers)).not.toContain(env.voiceTurnSecret);
  });

  it('a dropped player leaves the voice chat and can enter again', async () => {
    const { h, g } = await pair();
    h.room.send('voice', 'on'); g.room.send('voice', 'on');
    await until(() => voices(h.room).join() === 'on,on');
    g.room.reconnection.enabled = false;
    const token = g.room.reconnectionToken;
    cut(g.room);
    await until(() => voices(h.room)[1] === '');
    const back = await new Client(URL_).reconnect(token) as unknown as GRoom;
    const got = listen(back);
    back.send('voice', 'on');
    await until(() => voices(h.room)[1] === 'on');
    await until(() => got.servers.length === 1);
  });

  it('refuses malformed signals', () => {
    for (const bad of [null, 'x', {}, { t: 'offer', call: 'c' }, { t: 'offer', call: 'c', sdp: 'x'.repeat(6001) }, { t: 'bye', call: 'c' }, { t: 'ice', call: 1, candidate: '' }]) expect(voiceSignalOf(bad)).toBeNull();
    expect(voiceSignalOf({ t: 'ice', call: 'c', candidate: 'a', mid: 5, line: 'z', other: 1 })).toEqual({ t: 'ice', call: 'c', candidate: 'a', mid: null, line: null });
  });
});
