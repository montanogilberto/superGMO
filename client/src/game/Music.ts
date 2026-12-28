import { settings } from '../utils/settings';

/**
 * A piece of music as data: 16 steps per bar, played by synthesizers, so there is nothing to download.
 * Patterns repeat; `.` rests, 0-f are degrees of the scale (`0` = the root), drums use `x`.
 */
export interface Score {
  bpm: number;
  /** MIDI note of degree 0 in the bass. */
  root: number;
  /** Semitones of each degree. */
  scale: readonly number[];
  bass: string; lead: string;
  /** One chord per bar, as degrees. */
  pad: readonly (readonly number[])[];
  kick: string; snare: string; hat: string;
  voice: { bass: OscillatorType; lead: OscillatorType; pad: OscillatorType; /** Low-pass filter on the lead, Hz. */ bright: number; /** Seconds a lead note rings. */ ring: number };
}

const AHEAD = 0.35;

/** Plays a world's score. Calm music has no drums or lead; they join in when there is a fight. */
export class Music {
  private readonly score: Score;
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly noise: AudioBuffer;
  private readonly timer: ReturnType<typeof setInterval>;
  private step = 0;
  private at = 0;
  /** 0 calm, 1 fight, 2 boss. */
  tension = 0;

  constructor(ctx: AudioContext, noise: AudioBuffer, score: Score) {
    this.ctx = ctx; this.noise = noise; this.score = score;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(ctx.destination);
    this.timer = setInterval(() => this.fill(), 90);
  }

  private fill(): void {
    const { ctx } = this;
    if (ctx.state !== 'running') return;
    this.out.gain.setTargetAtTime(settings.get().music * 0.3, ctx.currentTime, 0.4);
    // After a hidden tab or a long pause, start again from now instead of playing everything missed.
    if (this.at < ctx.currentTime) this.at = ctx.currentTime + 0.05;
    const length = 60 / (this.score.bpm * (this.tension === 2 ? 1.12 : 1)) / 4;
    while (this.at < ctx.currentTime + AHEAD) { this.play(this.step++, this.at, length); this.at += length; }
  }

  private hz(degree: number, octave: number): number {
    const { scale, root } = this.score;
    const n = scale.length;
    return 440 * 2 ** ((root + octave * 12 + scale[degree % n]! + 12 * Math.floor(degree / n) - 69) / 12);
  }

  private play(step: number, t: number, length: number): void {
    const { bass, lead, pad, kick, snare, hat, voice } = this.score;
    const at = (pattern: string) => pattern[step % pattern.length]!;
    const fight = this.tension > 0;
    if (step % 16 === 0) for (const d of pad[Math.floor(step / 16) % pad.length]!) this.tone(voice.pad, this.hz(d, 2), t, length * 16, 0.05, 900, length * 4);
    const b = at(bass);
    if (b !== '.') this.tone(voice.bass, this.hz(parseInt(b, 16), 0), t, length * 1.7, 0.24, fight ? 700 : 380);
    if (at(hat) === 'x') this.hit(t, 0.035, fight ? 0.1 : 0.045, 7000, 'highpass');
    if (!fight) return;
    const l = at(lead);
    if (l !== '.') this.tone(voice.lead, this.hz(parseInt(l, 16), 2), t, voice.ring, 0.085, voice.bright);
    if (at(kick) === 'x') this.drum(t);
    if (at(snare) === 'x') this.hit(t, 0.13, 0.26, 1800, 'bandpass');
  }

  private tone(type: OscillatorType, hz: number, t: number, seconds: number, volume: number, cutoff: number, attack = 0.008): void {
    const o = this.ctx.createOscillator(); const f = this.ctx.createBiquadFilter(); const g = this.ctx.createGain();
    o.type = type; o.frequency.value = hz;
    f.type = 'lowpass'; f.frequency.value = cutoff;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(volume, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0005, t + seconds);
    o.connect(f).connect(g).connect(this.out);
    o.start(t); o.stop(t + seconds + 0.02);
  }

  private drum(t: number): void {
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.frequency.setValueAtTime(135, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + 0.22);
  }

  private hit(t: number, seconds: number, volume: number, hz: number, type: BiquadFilterType): void {
    const s = this.ctx.createBufferSource(); const f = this.ctx.createBiquadFilter(); const g = this.ctx.createGain();
    s.buffer = this.noise; f.type = type; f.frequency.value = hz;
    g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.8, seconds);
  }

  dispose(): void { clearInterval(this.timer); this.out.disconnect(); }
}
