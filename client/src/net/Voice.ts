import type { VoiceServer, VoiceSignal } from '@sgmo/shared';
import type { StringKey } from '../i18n/strings';
import { settings } from '../utils/settings';
import { Store } from '../utils/store';
import { session } from './GameSession';

/** `waiting`: this player is in, the teammate is not. */
export type VoiceStatus = 'off' | 'asking' | 'waiting' | 'connecting' | 'on';
interface Call { id: string; pc: RTCPeerConnection; /** Candidates that arrived before the other side's description. */ early: RTCIceCandidateInit[]; ready: boolean }

/** Finding a route takes a few seconds at most; after this, try again from scratch. */
const CONNECT_MS = 20_000;
const RETRY_MS = 3000;
const METER_MS = 200;
const SPEAKING_LEVEL = 0.015;
/** Keeps the "speaking" light on between words. */
const SPEAKING_HOLD_MS = 400;

/**
 * Voice chat with the teammate. The microphone is only opened when the player asks for it, and the audio goes
 * directly between both browsers; the game server just introduces them. Player 1 always makes the call.
 */
class Voice {
  readonly status = new Store<VoiceStatus>('off');
  readonly muted = new Store(false);
  /** The last attempt to reach the teammate did not work; another one is on its way. */
  readonly failed = new Store(false);
  readonly meSpeaking = new Store(false);
  readonly mateSpeaking = new Store(false);

  private mic: MediaStream | null = null;
  private call: Call | null = null;
  private servers: VoiceServer[] = [];
  private audio: HTMLAudioElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private meter: ReturnType<typeof setInterval> | null = null;
  private readonly heard = { me: 0, mate: 0 };

  constructor() {
    session.onVoiceServers = (servers) => { this.servers = servers; };
    session.onVoiceSignal = (signal) => { void this.receive(signal); };
    session.view.subscribe(() => this.sync());
    session.connection.subscribe(() => {
      // The server takes a player out of the voice chat when the connection drops.
      if (this.mic && session.connection.get() === 'CONNECTED') this.announce();
      this.sync();
    });
    settings.subscribe(() => { if (this.audio) this.audio.volume = settings.get().voiceVolume; });
  }

  /** Turns voice on. Returns what went wrong, if anything. */
  async join(): Promise<StringKey | null> {
    if (this.status.get() !== 'off') return null;
    // Browsers hide the microphone from pages without HTTPS (except localhost).
    if (!navigator.mediaDevices) return 'voiceInsecure';
    this.status.set('asking');
    let mic: MediaStream;
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      this.status.set('off');
      const name = (e as DOMException).name;
      return name === 'NotAllowedError' ? 'voiceDenied' : name === 'NotFoundError' ? 'voiceNoMic' : 'voiceMicFailed';
    }
    // The game may have ended while the browser was asking.
    if (!session.active) { mic.getTracks().forEach((track) => track.stop()); this.status.set('off'); return null; }
    this.mic = mic;
    mic.getAudioTracks()[0]!.onended = () => this.leave(); // unplugged, or permission withdrawn
    this.status.set('waiting');
    this.announce();
    this.sync();
    return null;
  }

  leave(): void {
    this.hangUp();
    this.mic?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    if (this.mic) session.send('voice', '');
    this.mic = null;
    this.muted.set(false);
    this.failed.set(false);
    // While `asking`, join() still owns the status and finishes on its own.
    if (this.status.get() !== 'asking') this.status.set('off');
  }

  toggleMute(): void {
    if (!this.mic) return;
    this.muted.set(!this.muted.get());
    for (const track of this.mic.getAudioTracks()) track.enabled = !this.muted.get();
    this.announce();
  }

  private announce(): void { session.send('voice', this.muted.get() ? 'muted' : 'on'); }

  /** Opens or closes the call to match who is present and using voice. */
  private sync(): void {
    const view = session.view.get();
    if (!view) { if (this.mic) this.leave(); return; }
    if (!this.mic) return;
    const me = view.players.find((p) => p.me);
    const mate = view.players.find((p) => !p.me);
    if (!me?.voice || me.connection !== 'CONNECTED' || !mate?.voice || mate.connection !== 'CONNECTED') {
      this.hangUp();
      this.failed.set(false);
      this.status.set('waiting');
      return;
    }
    if (this.status.get() === 'waiting') this.status.set('connecting');
    if (me.slot === 0 && !this.call && !this.timer) void this.dial();
  }

  private async dial(): Promise<void> {
    const call = this.open(crypto.randomUUID());
    this.timer = setTimeout(() => this.lost(call), CONNECT_MS);
    try {
      await call.pc.setLocalDescription();
      if (this.call === call) session.send('voice:signal', { t: 'offer', call: call.id, sdp: call.pc.localDescription!.sdp });
    } catch (e) { console.warn('[voice] could not call', (e as Error).name); this.lost(call); }
  }

  private async receive(signal: VoiceSignal): Promise<void> {
    if (!this.mic) return;
    if (signal.t === 'ice') {
      const candidate: RTCIceCandidateInit = { candidate: signal.candidate, sdpMid: signal.mid, sdpMLineIndex: signal.line };
      if (this.call?.id !== signal.call) return;
      if (this.call.ready) await this.call.pc.addIceCandidate(candidate).catch(() => undefined);
      else this.call.early.push(candidate);
      return;
    }
    if (signal.t === 'offer') this.hangUp();
    else if (this.call?.id !== signal.call) return;
    const call = signal.t === 'offer' ? this.open(signal.call) : this.call!;
    try {
      await call.pc.setRemoteDescription({ type: signal.t, sdp: signal.sdp });
      call.ready = true;
      for (const c of call.early.splice(0)) void call.pc.addIceCandidate(c).catch(() => undefined);
      if (signal.t === 'answer') return;
      await call.pc.setLocalDescription();
      if (this.call === call) session.send('voice:signal', { t: 'answer', call: call.id, sdp: call.pc.localDescription!.sdp });
    } catch (e) { console.warn('[voice] could not connect', (e as Error).name); this.lost(call); }
  }

  private open(id: string): Call {
    const pc = new RTCPeerConnection({ iceServers: this.servers });
    const call: Call = { id, pc, early: [], ready: false };
    this.call = call;
    this.status.set('connecting');
    for (const track of this.mic!.getAudioTracks()) pc.addTrack(track, this.mic!);
    pc.onicecandidate = ({ candidate: c }) => {
      if (c && this.call === call) session.send('voice:signal', { t: 'ice', call: id, candidate: c.candidate, mid: c.sdpMid, line: c.sdpMLineIndex });
    };
    pc.ontrack = ({ track, streams }) => {
      if (this.call !== call) return;
      this.audio ??= new Audio();
      this.audio.srcObject = streams[0] ?? new MediaStream([track]);
      this.audio.volume = settings.get().voiceVolume;
      void this.audio.play().catch((e: Error) => console.warn('[voice] could not play', e.name));
    };
    pc.onconnectionstatechange = () => {
      if (this.call !== call) return;
      if (pc.connectionState === 'connected') {
        this.stopTimer();
        this.failed.set(false);
        this.status.set('on');
        this.meter ??= setInterval(() => { void this.measure(call); }, METER_MS);
      } else if (pc.connectionState === 'disconnected') this.status.set('connecting'); // often comes back by itself
      else if (pc.connectionState === 'failed') this.lost(call);
    };
    return call;
  }

  /** The call broke. Player 1 dials again after a pause; player 2 waits for that call. */
  private lost(call: Call): void {
    if (this.call !== call) return;
    this.hangUp();
    this.failed.set(true);
    this.status.set('connecting');
    this.timer = setTimeout(() => { this.timer = null; this.sync(); }, RETRY_MS);
  }

  private hangUp(): void {
    this.stopTimer();
    if (this.meter) clearInterval(this.meter);
    this.meter = null;
    this.meSpeaking.set(false);
    this.mateSpeaking.set(false);
    if (this.audio) this.audio.srcObject = null;
    const call = this.call;
    this.call = null;
    call?.pc.close();
  }

  private stopTimer(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }

  private async measure(call: Call): Promise<void> {
    const stats = await call.pc.getStats().catch(() => null);
    if (!stats || this.call !== call) return;
    const now = performance.now();
    stats.forEach((s: { type: string; kind?: string; audioLevel?: number }) => {
      if (s.kind !== 'audio' || (s.audioLevel ?? 0) < SPEAKING_LEVEL) return;
      if (s.type === 'media-source') this.heard.me = now;
      else if (s.type === 'inbound-rtp') this.heard.mate = now;
    });
    this.meSpeaking.set(!this.muted.get() && now - this.heard.me < SPEAKING_HOLD_MS);
    this.mateSpeaking.set(now - this.heard.mate < SPEAKING_HOLD_MS);
  }
}

export const voice = new Voice();
