import { settings } from '../utils/settings';
import { Music, type Score } from './Music';

type Name = 'rifle' | 'spread' | 'laser' | 'enemy' | 'boom' | 'bigBoom' | 'hurt' | 'pickup' | 'jump' | 'bonus' | 'wave' | 'falling' | 'vent' | 'reload' | 'throw' | 'hit' | 'headshot' | 'kill';

/** Synthesized effects: no audio files to download. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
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
      this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.music = new Music(this.ctx, this.noise, this.score);
      this.music.tension = this.calm;
    }
    void this.ctx.resume();
  };

  /** 0 calm, 1 fight, 2 boss: the music follows. */
  set tension(v: number) { this.calm = v; if (this.music) this.music.tension = v; }

  play(name: Name): void {
    const { ctx, out } = this;
    if (!ctx || !out || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (t - (this.last.get(name) ?? -1) < 0.04) return;
    this.last.set(name, t);
    out.gain.value = settings.get().volume * 0.5;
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
      case 'rifle': hiss(3500, 0.08, 0.35); tone('square', 420, 110, 0.07, 0.12); break;
      case 'spread': hiss(2200, 0.18, 0.5); tone('square', 260, 60, 0.12, 0.16); break;
      case 'laser': tone('sawtooth', 1500, 220, 0.16, 0.16); break;
      case 'enemy': tone('triangle', 620, 240, 0.12, 0.12); break;
      case 'boom': hiss(1200, 0.4, 0.6); tone('sine', 140, 40, 0.3, 0.4); break;
      case 'bigBoom': hiss(900, 1.4, 1); tone('sine', 90, 25, 1.2, 0.8); break;
      case 'hurt': tone('sawtooth', 220, 90, 0.18, 0.25); break;
      case 'reload': tone('square', 900, 500, 0.03, 0.1); tone('square', 600, 1000, 0.04, 0.12, 0.18); break;
      case 'throw': hiss(1400, 0.16, 0.18); break;
      case 'hit': tone('triangle', 1500, 1100, 0.04, 0.16); break;
      case 'headshot': tone('triangle', 2300, 1700, 0.09, 0.24); break;
      case 'kill': tone('triangle', 1200, 1800, 0.12, 0.24); break;
      case 'pickup': tone('sine', 520, 780, 0.1, 0.25); tone('sine', 780, 1100, 0.14, 0.25, 0.08); break;
      case 'jump': tone('sine', 240, 460, 0.12, 0.12); break;
      case 'bonus': [523, 659, 784].forEach((f, i) => tone('triangle', f, f, 0.16, 0.2, i * 0.07)); break;
      case 'falling': tone('sine', 1300, 320, 0.7, 0.07); break;
      case 'vent': hiss(2600, 0.5, 0.3); tone('sine', 110, 60, 0.3, 0.25); break;
      case 'wave': tone('sine', 70, 180, 0.7, 0.6); hiss(500, 0.6, 0.4); break;
    }
  }

  dispose(): void { this.music?.dispose(); void this.ctx?.close(); this.ctx = null; }
}
