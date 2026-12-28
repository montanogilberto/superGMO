/** Realistic shots and explosions, computed once from noise: no audio files to download. */
export type Blast = 'rifle' | 'heavy' | 'spread' | 'cannon' | 'enemy' | 'boom' | 'bigBoom' | 'reload';

/** Noise between `lo` and `hi` Hz that starts at `at` and falls to 37 % every `fall` seconds. */
interface Layer { at: number; rise: number; fall: number; lo: number; hi: number; vol: number }
/** Low push of the gas: a sine that drops in pitch. */
interface Thump { from: number; to: number; drop: number; fall: number; vol: number }
interface Recipe {
  seconds: number;
  layers: Layer[];
  thump?: Thump;
  /** Metal parts: [when, pitch in Hz, volume]. */
  clicks?: [number, number, number][];
  /** Reflections off the trees: [delay, volume]. */
  echoes?: [number, number][];
  /** Saturation, as if recorded too close. */
  drive: number;
}

const RECIPES: Record<Blast, Recipe> = {
  rifle: {
    seconds: 0.75, drive: 2.6,
    layers: [
      { at: 0, rise: 0.0002, fall: 0.004, lo: 1800, hi: 14000, vol: 1.3 }, // crack
      { at: 0.001, rise: 0.0008, fall: 0.028, lo: 250, hi: 4200, vol: 1.5 }, // powder
      { at: 0.012, rise: 0.02, fall: 0.13, lo: 120, hi: 1100, vol: 0.13 }, // air
    ],
    thump: { from: 190, to: 58, drop: 0.022, fall: 0.045, vol: 0.9 },
    clicks: [[0.052, 3100, 0.09], [0.078, 2300, 0.07]],
    echoes: [[0.083, 0.16], [0.141, 0.1], [0.227, 0.06]],
  },
  // Deeper and longer than the rifle.
  heavy: {
    seconds: 0.95, drive: 3,
    layers: [
      { at: 0, rise: 0.0002, fall: 0.005, lo: 1300, hi: 11000, vol: 1.2 },
      { at: 0.001, rise: 0.001, fall: 0.034, lo: 160, hi: 3000, vol: 1.4 },
      { at: 0.013, rise: 0.025, fall: 0.17, lo: 90, hi: 900, vol: 0.12 },
    ],
    thump: { from: 150, to: 44, drop: 0.03, fall: 0.055, vol: 1 },
    clicks: [[0.075, 2100, 0.1], [0.12, 1600, 0.08]],
    echoes: [[0.09, 0.18], [0.155, 0.12], [0.25, 0.07]],
  },
  spread: {
    seconds: 1.1, drive: 3.2,
    layers: [
      { at: 0, rise: 0.0003, fall: 0.007, lo: 1000, hi: 10000, vol: 1.1 },
      { at: 0.001, rise: 0.001, fall: 0.034, lo: 120, hi: 2600, vol: 1.2 },
      { at: 0.015, rise: 0.03, fall: 0.2, lo: 70, hi: 800, vol: 0.08 },
    ],
    thump: { from: 140, to: 40, drop: 0.035, fall: 0.045, vol: 1 },
    clicks: [[0.19, 1500, 0.1], [0.275, 2000, 0.12]], // pump
    echoes: [[0.095, 0.2], [0.168, 0.13], [0.27, 0.08]],
  },
  // The T-Rex's: a dull, deep boom with little crack.
  cannon: {
    seconds: 1.5, drive: 3.4,
    layers: [
      { at: 0, rise: 0.0004, fall: 0.009, lo: 600, hi: 7000, vol: 0.9 },
      { at: 0.001, rise: 0.002, fall: 0.07, lo: 70, hi: 1800, vol: 1.2 },
      { at: 0.02, rise: 0.04, fall: 0.24, lo: 50, hi: 600, vol: 0.14 },
    ],
    thump: { from: 110, to: 34, drop: 0.045, fall: 0.1, vol: 1.1 },
    clicks: [[0.21, 1100, 0.1], [0.3, 1500, 0.1]],
    echoes: [[0.11, 0.2], [0.19, 0.13], [0.31, 0.08]],
  },
  // Heard from in front and farther away: less crack, more echo.
  enemy: {
    seconds: 0.8, drive: 1.8,
    layers: [
      { at: 0, rise: 0.0005, fall: 0.005, lo: 900, hi: 6000, vol: 0.7 },
      { at: 0.001, rise: 0.001, fall: 0.034, lo: 200, hi: 2300, vol: 1.4 },
      { at: 0.015, rise: 0.025, fall: 0.16, lo: 120, hi: 900, vol: 0.13 },
    ],
    thump: { from: 230, to: 80, drop: 0.02, fall: 0.04, vol: 0.6 },
    echoes: [[0.07, 0.24], [0.13, 0.16], [0.21, 0.1]],
  },
  boom: {
    seconds: 1.5, drive: 3,
    layers: [
      { at: 0, rise: 0.0004, fall: 0.012, lo: 700, hi: 8000, vol: 1 },
      { at: 0.002, rise: 0.003, fall: 0.11, lo: 50, hi: 1500, vol: 1 },
      { at: 0.03, rise: 0.06, fall: 0.3, lo: 40, hi: 420, vol: 0.2 },
    ],
    thump: { from: 95, to: 32, drop: 0.07, fall: 0.13, vol: 0.9 },
    echoes: [[0.12, 0.18], [0.23, 0.12]],
  },
  bigBoom: {
    seconds: 2.8, drive: 3.6,
    layers: [
      { at: 0, rise: 0.0005, fall: 0.02, lo: 500, hi: 7000, vol: 1 },
      { at: 0.002, rise: 0.005, fall: 0.22, lo: 35, hi: 1100, vol: 1 },
      { at: 0.05, rise: 0.12, fall: 0.6, lo: 30, hi: 300, vol: 0.2 },
    ],
    thump: { from: 75, to: 26, drop: 0.12, fall: 0.28, vol: 0.9 },
    echoes: [[0.17, 0.2], [0.31, 0.14]],
  },
  // Magazine out, magazine in, bolt.
  reload: {
    seconds: 1, drive: 1.2,
    layers: [
      { at: 0, rise: 0.001, fall: 0.012, lo: 900, hi: 5000, vol: 0.5 },
      { at: 0.42, rise: 0.001, fall: 0.018, lo: 400, hi: 3500, vol: 0.9 },
      { at: 0.7, rise: 0.012, fall: 0.02, lo: 1500, hi: 7000, vol: 0.4 },
      { at: 0.79, rise: 0.0005, fall: 0.012, lo: 700, hi: 6000, vol: 0.9 },
    ],
    clicks: [[0, 2100, 0.3], [0.42, 1300, 0.4], [0.79, 2600, 0.45]],
  },
};

const TAU = Math.PI * 2;
/** After this many `fall`s a layer is inaudible (-78 dB). Going on would only cost time. */
const GONE = 9;

/** One recording, with its loudest sample at 1. No two come out the same, so a burst does not sound like a loop. */
export function renderBlast(name: Blast, rate: number): Float32Array<ArrayBuffer> {
  const r = RECIPES[name];
  const n = Math.round(r.seconds * rate);
  const out = new Float32Array(n);
  const until = (seconds: number) => Math.min(n, Math.round(seconds * rate));
  const vary = (spread: number) => 1 + (Math.random() * 2 - 1) * spread;

  for (const l of r.layers) {
    const low = 1 - Math.exp((-TAU * l.lo * vary(0.08)) / rate);
    const high = 1 - Math.exp((-TAU * l.hi * vary(0.08)) / rate);
    const vol = l.vol * vary(0.1) * Math.sqrt(rate / (2 * l.hi)); // narrow bands lose energy
    const fall = l.fall * vary(0.08);
    let a = 0, b = 0, c = 0;
    const end = until(l.at + l.rise + fall * GONE);
    for (let i = Math.round(l.at * rate); i < end; i++) {
      const t = i / rate - l.at;
      a += high * (Math.random() * 2 - 1 - a);
      b += high * (a - b);
      c += low * (b - c);
      out[i]! += (b - c) * vol * (t < l.rise ? t / l.rise : Math.exp((l.rise - t) / fall));
    }
  }
  if (r.thump) {
    const { from, to, drop, fall, vol } = r.thump;
    const tune = vary(0.06);
    let phase = 0;
    const end = until(fall * GONE);
    for (let i = 0; i < end; i++) {
      const t = i / rate;
      phase += (TAU * tune * (to + (from - to) * Math.exp(-t / drop))) / rate;
      out[i]! += Math.sin(phase) * vol * Math.exp(-t / fall);
    }
  }
  for (const [at, pitch, vol] of r.clicks ?? []) {
    const f = pitch * vary(0.04);
    const end = until(at + 0.007 * GONE);
    for (let i = Math.round(at * rate); i < end; i++) {
      const t = i / rate - at;
      // Overtones that are not multiples of each other sound like metal.
      out[i]! += vol * Math.exp(-t / 0.007) * (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 1.53 * t) + 0.4 * Math.sin(TAU * f * 2.31 * t));
    }
  }
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i]! * r.drive);

  if (r.echoes) {
    const dry = out.slice();
    const soft = 1 - Math.exp((-TAU * 1300) / rate); // leaves swallow the highs
    for (const [delay, vol] of r.echoes) {
      const from = Math.round(delay * vary(0.06) * rate);
      let a = 0;
      for (let i = from; i < n; i++) { a += soft * (dry[i - from]! - a); out[i]! += a * vol; }
    }
  }

  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const fade = Math.round(0.05 * rate);
  for (let i = 0; i < n; i++) out[i]! *= Math.min(1, (n - 1 - i) / fade) / peak;
  return out;
}
