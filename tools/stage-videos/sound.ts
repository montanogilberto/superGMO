/** Music and effects of the stage videos, made from scratch: nothing here belongs to anyone else. */
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import type { Scene, Sound } from './scenes.ts';

const VOICES = 'tools/stage-videos/voices';
/** The spoken line, 48 kHz mono; null if there is none. A recording in another format (a phone's .m4a) wins over the generated .wav. */
function voiceOf(name: string): Float32Array | null {
  const files = readdirSync(VOICES).filter((f) => f.replace(/\.[^.]+$/, '') === name).sort((a, b) => Number(a.endsWith('.wav')) - Number(b.endsWith('.wav')));
  if (!files[0]) return null;
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', `${VOICES}/${files[0]}`, '-f', 's16le', '-ar', '48000', '-ac', '1', '-'], { maxBuffer: 1 << 26 });
  return Float32Array.from({ length: pcm.length >> 1 }, (_, i) => pcm.readInt16LE(i * 2) / 32768);
}

const RATE = 48_000;
/** Volume of everything else during a line. */
const DUCKED = 0.32;
const TAU = Math.PI * 2;
/** Chords in semitones from A (55 Hz), one per bar. */
const CHORDS: Record<Scene['mood'], number[][]> = {
  tense: [[0, 7, 12, 15], [0, 7, 12, 15], [-4, 3, 8, 12], [-2, 5, 10, 14]],
  danger: [[0, 7, 12, 13], [1, 8, 13, 17], [0, 7, 12, 15], [-2, 6, 10, 13]],
  hope: [[-4, 3, 8, 12], [3, 10, 15, 19], [-2, 5, 10, 14], [0, 7, 12, 16]],
  drill: [[0, 7, 12, 14], [0, 7, 12, 15], [-2, 5, 10, 14], [-4, 3, 8, 12]],
};
const BEAT: Record<Scene['mood'], number> = { tense: 0.6, danger: 0.46, hope: 0.7, drill: 0.5 };

/** Stereo, 16 bits. */
export function soundtrack(scene: Scene): Buffer {
  const n = Math.round(scene.seconds * RATE);
  const mix = [new Float32Array(n), new Float32Array(n)] as const;
  let seed = 5;
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
  /** Adds `sample(seconds since it began)`; `pan` from -1 to 1. */
  const add = (at: number, dur: number, pan: number, sample: (u: number) => number) => {
    const from = Math.max(0, Math.round(at * RATE));
    const to = Math.min(n, Math.round((at + dur) * RATE));
    const [l, r] = [Math.sqrt((1 - pan) / 2), Math.sqrt((1 + pan) / 2)];
    for (let i = from; i < to; i++) { const v = sample((i - from) / RATE); mix[0][i]! += v * l; mix[1][i]! += v * r; }
  };
  /** Noise through a one-pole low-pass filter. */
  const hiss = (cutoff: number) => { let y = 0; const k = 1 - Math.exp(-TAU * cutoff / RATE); return () => (y += (noise() - y) * k); };
  const drum = (at: number, power: number) => add(at, 0.7, 0, (u) => power * Math.sin(TAU * (48 * u + 9 * (1 - Math.exp(-u * 26)))) * Math.exp(-u * 6));

  // Jungle air and insects.
  const air = hiss(500);
  add(0, scene.seconds, 0, () => air() * 0.05);
  for (const pan of [-0.7, 0.6]) add(0, scene.seconds, pan, (u) => 0.004 * Math.sin(TAU * (3900 + pan * 300) * u) * Math.max(0, Math.sin(TAU * 11 * u)) * Math.max(0, Math.sin(TAU * (0.31 + pan * 0.05) * u)));

  const beat = BEAT[scene.mood];
  const bar = beat * 4;
  const chords = CHORDS[scene.mood];
  for (let b = 0; b * bar < scene.seconds; b++) {
    const chord = chords[b % chords.length]!;
    chord.forEach((semi, i) => {
      const f = 55 * 2 ** (semi / 12) * (i > 1 ? 2 : 1);
      // Soft strings: a few harmonics, slightly out of tune with each other.
      add(b * bar, bar + 0.6, (i - 1.5) * 0.4, (u) => {
        const env = Math.min(1, u / 0.5) * Math.min(1, Math.max(0, bar + 0.6 - u) / 0.6);
        let v = 0;
        for (let h = 1; h <= 5; h++) v += (Math.sin(TAU * f * h * u) + Math.sin(TAU * f * 1.004 * h * u)) / h ** 1.6;
        return v * env * 0.028;
      });
    });
    // Low pulse in eighths, and drums.
    for (let q = 0; q < 8; q++) {
      const f = 55 * 2 ** (chord[0]! / 12);
      add(b * bar + (q * beat) / 2, beat / 2, 0, (u) => 0.11 * Math.tanh(2.4 * Math.sin(TAU * f * u)) * Math.exp(-u * 9) * Math.min(1, u * 200));
    }
    const hits = scene.mood === 'hope' ? [0] : scene.mood === 'tense' ? [0, 2.5] : [0, 1, 1.5, 2.5, 3];
    for (const h of hits) drum(b * bar + h * beat, h === 0 ? 0.32 : 0.2);
    if (scene.mood === 'drill') for (let q = 0; q < 16; q++) { const s = hiss(7000); add(b * bar + (q * beat) / 4, 0.07, 0.2, (u) => s() * (q % 4 === 2 ? 0.13 : 0.05) * Math.exp(-u * 60)); }
  }

  const effects: Record<Sound, (at: number) => void> = {
    hit: (at) => { drum(at, 0.6); const s = hiss(1400); add(at, 1.6, 0, (u) => s() * 0.5 * Math.exp(-u * 4)); },
    boom: (at) => { const s = hiss(420); add(at, 1.8, 0, (u) => (s() * 2.4 + 0.5 * Math.sin(TAU * 38 * u)) * 0.55 * Math.exp(-u * 3.2) * Math.min(1, u * 300)); },
    step: (at) => { const s = hiss(900); add(at, 0.16, 0, (u) => s() * 0.55 * Math.exp(-u * 32)); },
    alarm: (at) => add(at, 0.8, 0.3, (u) => 0.06 * Math.tanh(3 * Math.sin(TAU * (u % 0.4 < 0.2 ? 620 : 480) * u)) * Math.min(1, (0.8 - u) * 8)),
    riser: (at) => { const s = hiss(3000); add(at, 0.75, 0, (u) => (s() * 0.4 + 0.08 * Math.sin(TAU * (160 + 500 * u) * u)) * (u / 0.75) ** 2); },
    roar: (at) => { const s = hiss(700); add(at, 1.9, 0, (u) => { const env = Math.min(1, u * 7) * Math.min(1, Math.max(0, 1.9 - u) * 1.4); const f = 74 - 14 * u; return env * 0.5 * Math.tanh(2.2 * (Math.sin(TAU * f * u + 2.2 * Math.sin(TAU * 27 * u)) * 0.8 + s() * 1.6)); }); },
    shots: (at) => { for (let i = 0; i < 4; i++) { const s = hiss(3600); add(at + i * 0.13, 0.2, i % 2 ? 0.35 : -0.35, (u) => (s() * 0.7 + 0.25 * Math.sin(TAU * 110 * u)) * 0.5 * Math.exp(-u * 26)); } },
    shine: (at) => [0, 4, 7, 12, 16].forEach((semi, i) => add(at + i * 0.09, 2.6, i * 0.3 - 0.6, (u) => 0.05 * Math.sin(TAU * 440 * 2 ** (semi / 12) * u) * Math.exp(-u * 1.6))),
    buzz: (at) => add(at, 3, 0, (u) => 0.06 * Math.tanh(4 * Math.sin(TAU * 100 * u)) * (0.6 + 0.4 * Math.sin(TAU * 7 * u)) * Math.min(1, u * 5, Math.max(0, 3 - u) * 2)),
  };
  for (const [at, sound] of scene.sounds) effects[sound](at);

  // Music and effects step back while someone speaks.
  const voice = new Float32Array(n);
  const duck = new Float32Array(n).fill(1);
  scene.lines.forEach(({ from }, i) => {
    const said = voiceOf(`${scene.id}-${i + 1}`);
    if (!said) { console.warn(`${scene.id}: line ${i + 1} has no voice`); return; }
    const at = Math.round((from + 0.05) * RATE);
    for (let k = 0; k < said.length && at + k < n; k++) voice[at + k]! += said[k]!;
    const ramp = 0.18 * RATE;
    for (let k = Math.max(0, Math.round(at - ramp)); k < Math.min(n, at + said.length + ramp); k++) {
      const inside = Math.min(1, (k - at + ramp) / ramp, (at + said.length + ramp - k) / ramp);
      duck[k] = Math.min(duck[k]!, 1 - (1 - DUCKED) * inside);
    }
  });

  const pcm = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const env = Math.min(1, i / RATE / 0.3, (n - i) / RATE / 0.8);
    for (const c of [0, 1] as const) pcm.writeInt16LE(Math.round(Math.tanh(mix[c][i]! * 1.15 * duck[i]! + voice[i]! * 1.1) * env * 30_000), i * 4 + c * 2);
  }
  return pcm;
}
