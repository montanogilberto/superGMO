import { settings } from '../utils/settings';
import { renderBlast, type Blast } from './gunshots';
import { Music, type Score } from './Music';

type Name = 'roar' | 'growl' | 'dying' | 'cannon' | 'rifle' | 'heavy' | 'spread' | 'laser' | 'plasma' | 'rail' | 'storm' | 'omega' | 'drop' | 'block' | 'enemy' | 'boom' | 'bigBoom' | 'hurt' | 'pickup' | 'jump' | 'bonus' | 'wave' | 'falling' | 'vent' | 'reload' | 'throw' | 'hit' | 'headshot' | 'kill' | 'fanfare';

/** How loud each recording plays, and how many different takes there are of it. */
const BLASTS: Record<Blast, { vol: number; takes: number }> = {
  rifle: { vol: 0.5, takes: 4 },
  heavy: { vol: 0.65, takes: 3 },
  spread: { vol: 0.75, takes: 2 },
  cannon: { vol: 0.85, takes: 2 },
  enemy: { vol: 0.4, takes: 3 },
  boom: { vol: 0.85, takes: 1 },
  bigBoom: { vol: 1, takes: 1 },
  reload: { vol: 0.3, takes: 1 },
};
const isBlast = (name: Name): name is Blast => name in BLASTS;

/** Where a sound comes from: metres to the listener, and side from -1 (left) to 1 (right). */
export interface Place { distance: number; pan: number }

/** Kept between games, so only the first one pays for computing them. */
let store: { rate: number; takes: Record<Blast, AudioBuffer[]> } | null = null;
function record(ctx: AudioContext, name: Blast): AudioBuffer {
  const data = renderBlast(name, ctx.sampleRate);
  const b = ctx.createBuffer(1, data.length, ctx.sampleRate);
  b.copyToChannel(data, 0);
  return b;
}
/** Computes the recordings one at a time, so the page never freezes. First one of each, then the other takes. */
function prepare(ctx: AudioContext): void {
  if (store?.rate === ctx.sampleRate) return;
  const takes: Record<Blast, AudioBuffer[]> = { rifle: [], heavy: [], spread: [], cannon: [], enemy: [], boom: [], bigBoom: [], reload: [] };
  store = { rate: ctx.sampleRate, takes };
  const names = Object.keys(BLASTS) as Blast[];
  const next = (): void => {
    const name = names.filter((n) => takes[n].length < BLASTS[n].takes).sort((p, q) => takes[p].length - takes[q].length)[0];
    if (!name) return;
    takes[name].push(record(ctx, name));
    setTimeout(next, 30);
  };
  setTimeout(next, 0);
}
function take(ctx: AudioContext, name: Blast): AudioBuffer {
  prepare(ctx);
  const all = store!.takes[name];
  if (all.length === 0) all.push(record(ctx, name)); // needed before its turn
  return all[Math.floor(Math.random() * all.length)]!;
}

/** Synthesized effects: no audio files to download. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  /** Shots and explosions pass through a limiter, so many at once do not distort. */
  private blasts: DynamicsCompressorNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly last = new Map<Name, number>();
  private music: Music | null = null;
  private readonly score: Score;
  private calm = 0;
  constructor(score: Score) { this.score = score; }

  /** Browsers only allow audio after a user gesture. */
  unlock = (): void => {
    if (!this.ctx) {
      try { this.ctx = new AudioContext(); } catch { return; }
      this.out = this.ctx.createGain();
      this.out.connect(this.ctx.destination);
      this.blasts = this.ctx.createDynamicsCompressor();
      this.blasts.threshold.value = -8;
      this.blasts.ratio.value = 8;
      this.blasts.attack.value = 0.002;
      this.blasts.release.value = 0.12;
      this.blasts.connect(this.out);
      prepare(this.ctx);
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.music = new Music(this.ctx, this.noise, this.score);
      this.music.tension = this.calm;
    }
    void this.ctx.resume();
  };

  private blast(ctx: AudioContext, bus: AudioNode, name: Blast, place?: Place): void {
    const s = ctx.createBufferSource();
    const g = ctx.createGain();
    s.buffer = take(ctx, name);
    s.playbackRate.value = 0.96 + Math.random() * 0.08;
    g.gain.value = BLASTS[name].vol * (0.9 + Math.random() * 0.1);
    s.connect(g);
    if (place) {
      // Air and leaves dull a far shot as well as making it quieter.
      const far = Math.max(0, place.distance - 3);
      const f = ctx.createBiquadFilter();
      const p = ctx.createStereoPanner();
      g.gain.value /= 1 + far / 14;
      f.type = 'lowpass';
      f.frequency.value = Math.max(900, 16000 / (1 + far / 6));
      p.pan.value = Math.max(-1, Math.min(1, place.pan)) * 0.8;
      g.connect(f).connect(p).connect(bus);
    } else g.connect(bus);
    s.start();
  }

  /** 0 calm, 1 fight, 2 boss: the music follows. */
  set tension(v: number) { this.calm = v; if (this.music) this.music.tension = v; }

  /** Without a `place` the sound is the player's own. */
  play(name: Name, place?: Place): void {
    const { ctx, out, blasts } = this;
    if (!ctx || !out || !blasts || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (t - (this.last.get(name) ?? -1) < 0.04) return;
    this.last.set(name, t);
    out.gain.value = settings.get().volume * 0.5;
    if (isBlast(name)) { this.blast(ctx, blasts, name, place); return; }
    const tone = (type: OscillatorType, from: number, to: number, dur: number, vol: number, at = 0) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(from, t + at);
      o.frequency.exponentialRampToValueAtTime(to, t + at + dur);
      g.gain.setValueAtTime(vol, t + at);
      g.gain.exponentialRampToValueAtTime(0.001, t + at + dur);
      o.connect(g).connect(out);
      o.start(t + at);
      o.stop(t + at + dur);
    };
    const hiss = (freq: number, dur: number, vol: number) => {
      const s = ctx.createBufferSource();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      s.buffer = this.noise;
      f.type = 'lowpass';
      f.frequency.setValueAtTime(freq, t);
      f.frequency.exponentialRampToValueAtTime(80, t + dur);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(f).connect(g).connect(out);
      s.start(t, Math.random() * 0.5, dur);
    };
    switch (name) {
      case 'laser': tone('sawtooth', 1500, 220, 0.16, 0.16); break;
      case 'plasma': tone('square', 900, 260, 0.12, 0.1); tone('sine', 420, 140, 0.14, 0.2); break;
      case 'rail': tone('sawtooth', 2400, 120, 0.3, 0.2); hiss(5200, 0.22, 0.2); break;
      case 'storm': [0, 0.03, 0.06].forEach((at, i) => tone('sawtooth', 1300 + i * 260, 240, 0.14, 0.1, at)); break;
      case 'omega': tone('sawtooth', 520, 60, 0.4, 0.24); tone('square', 1800, 200, 0.2, 0.08); hiss(2400, 0.35, 0.28); break;
      case 'drop': tone('sine', 880, 1320, 0.16, 0.2); tone('sine', 1320, 1760, 0.22, 0.16, 0.1); break;
      case 'block': tone('triangle', 700, 340, 0.16, 0.22); break;
      case 'hurt': tone('sawtooth', 220, 90, 0.18, 0.25); break;
      case 'throw': hiss(1400, 0.16, 0.18); break;
      case 'hit': tone('triangle', 1500, 1100, 0.04, 0.16); break;
      case 'headshot': tone('triangle', 2300, 1700, 0.09, 0.24); break;
      case 'kill': tone('triangle', 1200, 1800, 0.12, 0.24); break;
      case 'pickup': tone('sine', 520, 780, 0.1, 0.25); tone('sine', 780, 1100, 0.14, 0.25, 0.08); break;
      case 'roar': tone('sawtooth', 170, 55, 0.75, 0.22); tone('sawtooth', 121, 43, 0.8, 0.2, 0.03); hiss(1300, 0.8, 0.3); break;
      case 'growl': tone('sawtooth', 120, 62, 0.2, 0.16); hiss(700, 0.2, 0.14); break;
      case 'dying': tone('sawtooth', 190, 34, 1.5, 0.24); tone('sawtooth', 133, 27, 1.6, 0.2, 0.05); hiss(1000, 1.4, 0.3); break;
      case 'jump': tone('sine', 240, 460, 0.12, 0.12); break;
      case 'bonus': [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.16, 0.2, i * 0.07)); break;
      case 'falling': tone('sine', 1300, 320, 0.7, 0.07); break;
      case 'vent': hiss(2600, 0.5, 0.3); tone('sine', 110, 60, 0.3, 0.25); break;
      case 'fanfare': [392, 523, 659, 784, 1047, 784, 1047].forEach((f, i) => { tone('triangle', f, f, i === 6 ? 0.9 : 0.2, 0.26, i * 0.13); tone('square', f / 2, f / 2, i === 6 ? 0.7 : 0.15, 0.05, i * 0.13); }); break;
      case 'wave': tone('sine', 70, 180, 0.7, 0.6); hiss(500, 0.6, 0.4); break;
    }
  }

  dispose(): void { this.music?.dispose(); void this.ctx?.close(); this.ctx = null; }
}
