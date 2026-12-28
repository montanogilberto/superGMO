/**
 * The videos between stages: what is said, who acts and where the camera is. `make.ts` films them with the real game engine.
 * Coordinates are those of the level: +X is forwards, Y up. Times are seconds from the start of the video.
 */
export type Vec = [number, number, number];
export type Who = 'COMANDANTE' | 'GAEL' | 'GILBERTITO';
export type Sound = 'hit' | 'boom' | 'step' | 'alarm' | 'riser' | 'roar' | 'shots' | 'shine' | 'buzz';

export interface Act { y?: number; moving?: boolean; crouch?: boolean; prone?: boolean; airborne?: boolean; climbing?: boolean; windup?: boolean; attack?: boolean; tilt?: number }
/** What a shot may do on each frame. `facing` in radians: 0 = forwards, PI = towards the start. */
export interface Stage {
  put(name: string, x: number, z: number, facing: number, act?: Act): void;
  /** Happens once, on the first frame at or after `at`. */
  once(at: number, key: string, run: () => void): void;
  explode(x: number, y: number, z: number, size: number): void;
  wave(x: number, z: number): void;
  shoot(owner: number, from: Vec, to: Vec): void;
  shake(amount: number): void;
  /** Glowing props: the energy beam of the generator and the recovered core. */
  beam(x: number, z: number, power: number): void;
  core(x: number, y: number, z: number, size: number): void;
}
export interface Camera { at: Vec; look: Vec; fov?: number }
/** `k` goes from 0 to 1 along the shot; `t` is the time of the video. */
export interface Shot { until: number; camera(k: number, t: number): Camera; act?(s: Stage, k: number, t: number): void; exposure?: number }
export interface Line { from: number; to: number; who: Who; text: string }
export interface Scene {
  id: string; level: 'jungle' | 'bootcamp'; seconds: number;
  title: { from: number; to: number; text: string; sub: string };
  goal: { from: number; label: string; text: string };
  cast: Record<string, 'gael' | 'gilbertito' | 'grunt' | 'gunner' | 'drone' | 'generator' | 'boss'>;
  lines: Line[]; shots: Shot[]; sounds: [number, Sound][];
  mood: 'tense' | 'danger' | 'hope' | 'drill';
}

const mix = (a: Vec, b: Vec, k: number): Vec => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const smooth = (k: number) => k * k * (3 - 2 * k);
const dolly = (a: Vec, b: Vec, lookA: Vec, lookB: Vec = lookA, fov = 40) => (k: number): Camera => ({ at: mix(a, b, smooth(k)), look: mix(lookA, lookB, smooth(k)), fov });
const every = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const { PI, sin, cos, max, min } = Math;

export const SCENES: Scene[] = [
  {
    id: 'jungle-patrol', level: 'jungle', seconds: 18, mood: 'tense',
    title: { from: 0.7, to: 4, text: 'SELVA', sub: 'LA INVASIÓN COMIENZA' },
    goal: { from: 15.3, label: 'OBJETIVO', text: 'ELIMINA A LA PATRULLA' },
    cast: { gael: 'gael', gil: 'gilbertito', a: 'grunt', b: 'grunt', c: 'gunner', d: 'grunt', e: 'gunner' },
    lines: [
      { from: 4.5, to: 8.6, who: 'COMANDANTE', text: 'Perdimos contacto con la base de la selva. Investiguen.' },
      { from: 9, to: 12.5, who: 'GILBERTITO', text: 'Detecto un generador. Alguien alimenta máquinas ahí adentro.' },
      { from: 12.8, to: 15, who: 'GAEL', text: 'Entonces vamos a cortarles la luz.' },
    ],
    sounds: [[0.6, 'hit'], [9, 'buzz'], [15, 'hit'], ...every(15.2, 17.6, 0.45).map((t): [number, Sound] => [t, 'step'])],
    shots: [
      { until: 4.3, camera: dolly([-12, 13, 3], [6, 8.5, 1], [22, 2, 0], [40, 1, 0], 42) },
      { until: 8.8, camera: (_k, t) => { const x = 1 + (t - 4.3) * 2.3; return { at: [x - 4.2, 1.7, 0.5], look: [x + 6, 1.25, -0.1], fov: 38 }; },
        act: (s, _k, t) => { const x = 1 + (t - 4.3) * 2.3; s.put('gael', x, -0.8, 0, { moving: true }); s.put('gil', x - 0.25, 0.85, 0, { moving: true }); } },
      { until: 12.65, camera: dolly([17.75, 1.5, 1.5], [17.45, 1.48, 1.15], [16, 1.37, 0.75], [16, 1.39, 0.75], 34),
        act: (s, _k, t) => { s.put('gil', 16, 0.8, 0.25 + 0.12 * sin(t * 0.9)); s.put('gael', 15, -0.9, 0); } },
      { until: 15.05, camera: dolly([17.7, 1.42, -1.35], [17.4, 1.42, -1.1], [16, 1.36, -0.72], [16, 1.38, -0.75], 34),
        act: (s) => { s.put('gael', 16, -0.8, -0.2); s.put('gil', 15, 0.9, 0); } },
      { until: 18, camera: (k, t) => { const x = 36 - (t - 15) * 1.7; return { at: [x - 6.2, 0.7 + 0.25 * k, 1.2], look: [x + 1, 1.35, 0], fov: 40 }; },
        act: (s, _k, t) => { const x = 36 - (t - 15) * 1.7; const m = { moving: true }; s.put('a', x, 0, PI, m); s.put('b', x + 1.5, -1.9, PI, m); s.put('c', x + 1.6, 1.9, PI, m); s.put('d', x + 3.6, 0.9, PI, m); s.put('e', x + 3.7, -1.1, PI, m); } },
    ],
  },
  {
    id: 'jungle-generator', level: 'jungle', seconds: 15.5, mood: 'tense',
    title: { from: 0.6, to: 3.6, text: 'EL GENERADOR', sub: 'LA FUENTE DE SU ENERGÍA' },
    goal: { from: 12.6, label: 'OBJETIVO', text: 'DESTRUYE EL GENERADOR Y SU GUARDIA' },
    cast: { gael: 'gael', gil: 'gilbertito', gen: 'generator', a: 'gunner', b: 'grunt', c: 'grunt' },
    lines: [
      { from: 3.9, to: 7.15, who: 'GILBERTITO', text: 'Ahí está. Transmite energía a todas sus máquinas.' },
      { from: 7.3, to: 9.87, who: 'COMANDANTE', text: 'Destrúyanlo y se quedarán sin fuerza.' },
      { from: 10, to: 12.4, who: 'GAEL', text: 'Cúbreme, que voy a entrar.' },
    ],
    sounds: [[0.5, 'hit'], [0.8, 'buzz'], [3.8, 'buzz'], [7.2, 'hit'], [12.4, 'riser'], [12.5, 'buzz']],
    shots: [
      { until: 3.8, camera: (k) => { const a = PI * 0.9 - k * 0.55; return { at: [63 + cos(a) * 9.5, 1.6 + k * 1.4, sin(a) * 8], look: [63, 2.7, 0], fov: 46 }; }, act: (s, _k, t) => guards(s, t) },
      { until: 7.15, camera: dolly([55.6, 0.8, 1.6], [56.8, 0.9, 1.2], [63, 4, 0], [63, 3.2, 0], 48), act: (s, _k, t) => guards(s, t) },
      { until: 9.85, camera: dolly([52.4, 1.9, 1.4], [52.9, 1.75, 0.9], [62, 1.3, -0.4], [62, 1.4, -0.4], 42),
        act: (s, _k, t) => { guards(s, t); s.put('gael', 54.8, -1, 0, { crouch: true }); s.put('gil', 54.6, 1.4, 0.05, { crouch: true }); } },
      { until: 12.5, camera: dolly([56.4, 1.42, -2], [56.15, 1.42, -1.7], [54.8, 1.34, -1], [54.8, 1.36, -1], 36),
        act: (s) => { s.put('gael', 54.8, -1, 0.1); s.put('gil', 53.7, 0.9, 0); } },
      { until: 15.5, camera: dolly([52, 2.4, 3.4], [55.5, 1.7, 2.6], [63, 1.8, 0], [63, 2.2, 0], 44),
        act: (s, _k, t) => { guards(s, t); const x = 53 + max(0, t - 12.7) * 3.4; s.put('gael', min(x, 60), -0.7, 0, { moving: true }); s.put('gil', min(x, 60) - 0.8, 1, 0, { moving: true }); } },
    ],
  },
  {
    id: 'jungle-ambush', level: 'jungle', seconds: 15.5, mood: 'danger',
    title: { from: 0.6, to: 3.3, text: 'LA EMBOSCADA', sub: 'NOS ESTABAN ESPERANDO' },
    goal: { from: 12.7, label: 'OBJETIVO', text: 'SOBREVIVE A LA EMBOSCADA' },
    cast: { gael: 'gael', gil: 'gilbertito', a: 'drone', b: 'drone', c: 'drone', d: 'grunt', e: 'gunner', f: 'grunt', g: 'gunner', h: 'grunt' },
    lines: [
      { from: 3.5, to: 6.4, who: 'COMANDANTE', text: 'Los localizaron. Prepárense para el ataque.' },
      { from: 6.7, to: 9.78, who: 'GILBERTITO', text: 'Drones arriba, soldados al frente. ¡Nos rodean!' },
      { from: 9.9, to: 12.5, who: 'GAEL', text: 'Que vengan. Espalda con espalda.' },
    ],
    sounds: [[0.5, 'hit'], [3.4, 'alarm'], [4.4, 'alarm'], [6.5, 'hit'], ...every(6.8, 9.2, 0.42).map((t): [number, Sound] => [t, 'step']), [9.7, 'riser'], [12.5, 'hit'], [12.7, 'shots'], [13.5, 'shots'], [14, 'boom'], [14.4, 'shots']],
    shots: [
      { until: 3.4, camera: (_k, t) => { const x = 82 + t * 1.5; return { at: [x + 6.6, 1.1, -1.3], look: [x, 1.25, 0], fov: 38 }; },
        act: (s, _k, t) => { const x = 82 + t * 1.5; s.put('gael', x, -0.8, 0, { moving: true }); s.put('gil', x - 0.3, 0.9, 0, { moving: true }); } },
      { until: 6.55, camera: dolly([88, 1.1, 0.4], [87.4, 1.4, 0.2], [100, 4.8, 0], [98, 3.6, 0], 46),
        act: (s, k, t) => { const x = 107 - k * 15; s.put('a', x, sin(t * 2) * 0.5, PI, { y: 4 - k, moving: true }); s.put('b', x + 2.5, -2.8, PI, { y: 4.8 - k * 1.2, moving: true }); s.put('c', x + 2, 2.9, PI, { y: 4.4 - k, moving: true }); } },
      { until: 9.75, camera: dolly([90.5, 0.75, -0.6], [90, 0.9, 0.5], [98, 1.4, 0], [97.5, 1.4, 0], 44),
        act: (s, k) => { const x = 101 - k * 5.2; const m = { moving: true }; s.put('d', x, 0.3, PI, m); s.put('e', x + 1.2, -2.4, PI, m); s.put('f', x + 1.4, 2.5, PI, m); s.put('g', x + 3, 1.3, PI, m); s.put('h', x + 3.2, -1, PI, m); s.put('a', x + 1, -1.6, PI, { y: 3.4, moving: true }); s.put('b', x + 1.5, 2, PI, { y: 3.1, moving: true }); } },
      { until: 12.6, camera: (k) => { const a = -0.95 + k * 0.75; return { at: [87 + cos(a) * 3.5, 1.5, sin(a) * 3.5], look: [87, 1.18, 0], fov: 38 }; },
        act: (s) => { s.put('gael', 87.3, -0.08, 0); s.put('gil', 86.62, 0.08, PI); } },
      { until: 15.5, camera: (k) => { const a = 2.3 - k * 0.5; return { at: [87 + cos(a) * 6.5, 2.6 - k * 0.4, sin(a) * 6.5], look: [88.5, 1.2, 0], fov: 44 }; },
        act: (s) => {
          s.put('gael', 87.4, -0.6, 0.02); s.put('gil', 87, 1, 0.1);
          s.put('d', 96, 0, PI, { moving: false }); s.put('e', 97, -2.4, PI); s.put('g', 97, 2.6, PI); s.put('a', 95, -1.6, PI, { y: 2.9 }); s.put('b', 95.5, 1.9, PI, { y: 3.2 });
          for (const at of every(12.8, 15.2, 0.16)) s.once(at, `s${at}`, () => { s.shoot(0, [88.3, 1.25, -0.5], [96, 1.3, -1 + sin(at * 9)]); s.shoot(1, [87.9, 1.25, 1.1], [96, 1.8 + sin(at * 7), 1.6]); });
          for (const at of every(13, 15.2, 0.35)) s.once(at, `e${at}`, () => s.shoot(-1, [96, 1.3, -2.3], [86, 1.6, -2.4 + sin(at * 5)]));
          s.once(14, 'boom', () => s.explode(95.2, 3, 1.9, 2.4));
        } },
    ],
  },
  {
    id: 'jungle-boss', level: 'jungle', seconds: 18, mood: 'danger',
    title: { from: 5.3, to: 8.5, text: 'COLOSO DE HIERRO', sub: 'GUARDIÁN DEL PRIMER NÚCLEO' },
    goal: { from: 15.1, label: 'DERROTA AL COLOSO', text: 'SALTA SU ONDA EXPANSIVA' },
    cast: { gael: 'gael', gil: 'gilbertito', boss: 'boss' },
    lines: [
      { from: 0.6, to: 2.3, who: 'GAEL', text: '¿Oyes esos pasos?' },
      { from: 2.5, to: 4.8, who: 'GILBERTITO', text: 'Esos no son pasos. Son temblores.' },
      { from: 8.9, to: 12, who: 'GILBERTITO', text: 'Cuatro sistemas de ataque, y todos nos apuntan.' },
      { from: 12.3, to: 14.8, who: 'GAEL', text: 'Mejor. Así no hay que buscarlo.' },
    ],
    sounds: [[0.4, 'boom'], [1.5, 'boom'], [2.6, 'boom'], [3.7, 'boom'], [4.4, 'riser'], [5.1, 'hit'], [6.1, 'roar'], [15, 'hit'], [15.1, 'roar'], [16.1, 'boom']],
    shots: [
      { until: 2.4, camera: dolly([120.6, 1.5, -0.9], [120.2, 1.45, -0.6], [118.6, 1.36, -0.25], [118.6, 1.36, -0.2], 38),
        act: (s) => { s.put('gael', 118.6, -0.75, 0); s.put('gil', 118.2, 0.65, 0); for (const at of [0.4, 1.5]) s.once(at, `q${at}`, () => s.shake(0.4)); } },
      { until: 5, camera: dolly([125, 0.35, 1.9], [125.6, 0.4, 1.7], [131, 1, 0], [130, 1, 0], 44),
        act: (s, _k, t) => { s.put('boss', 134 - (t - 2.4) * 1.5, 0, PI, { moving: true }); for (const at of [2.6, 3.7, 4.8]) s.once(at, `q${at}`, () => s.shake(0.55)); } },
      { until: 8.8, camera: dolly([123.4, 0.7, 2.3], [124.2, 0.9, 1.5], [130, 1.6, 0], [130, 3, 0], 50),
        act: (s, _k, t) => { s.put('boss', 130, 0, PI, { windup: t > 5.7 && t < 6.8, attack: t >= 6.8 && t < 8.2 }); s.once(6.3, 'roar', () => s.shake(0.9)); s.once(6.9, 'roar2', () => s.shake(0.8)); } },
      { until: 12.15, camera: dolly([116.8, 2.1, 0.9], [117.3, 1.9, 0.4], [129, 2.2, 0], [129, 2.3, 0], 42),
        act: (s) => { s.put('gael', 120.2, -1.5, 0); s.put('gil', 120, 1.9, 0); s.put('boss', 130, 0, PI); } },
      { until: 14.95, camera: dolly([122, 1.42, -2], [121.75, 1.42, -1.75], [120.2, 1.36, -1.1], [120.2, 1.38, -1.1], 34),
        act: (s) => { s.put('gael', 120.2, -1.1, -0.1); s.put('gil', 119.2, 0.9, 0); } },
      { until: 18, camera: dolly([115.5, 2.4, 3.6], [116.4, 2.1, 3], [128, 1.9, 0], [128, 1.9, 0], 46),
        act: (s, _k, t) => {
          s.put('boss', 129, 0, PI, { windup: t < 16, attack: t >= 16 && t < 17.4 });
          const jump = (from: number) => { const u = (t - from) / 0.75; return u > 0 && u < 1 ? 4 * u * (1 - u) * 1.5 : 0; };
          s.put('gael', 119.5, -1.4, 0, { y: jump(16.75), airborne: jump(16.75) > 0 }); s.put('gil', 119.2, 1.5, 0, { y: jump(16.8), airborne: jump(16.8) > 0 });
          s.once(16.1, 'wave', () => { s.wave(129, 0); s.explode(127.5, 0.4, 0, 1.6); });
        } },
    ],
  },
  {
    id: 'jungle-end', level: 'jungle', seconds: 18.5, mood: 'hope',
    title: { from: 4.4, to: 7.6, text: 'PRIMER NÚCLEO', sub: 'RECUPERADO  /  QUEDAN NUEVE' },
    goal: { from: 15.8, label: 'SELVA', text: 'MISIÓN CUMPLIDA' },
    cast: { gael: 'gael', gil: 'gilbertito', boss: 'boss' },
    lines: [
      { from: 7.9, to: 10, who: 'GAEL', text: 'Uno menos. ¿Y el núcleo?' },
      { from: 10.3, to: 13.4, who: 'GILBERTITO', text: 'Hay más señales como esta, en otros territorios.' },
      { from: 13.6, to: 15.6, who: 'GILBERTITO', text: 'La invasión está coordinada.' },
    ],
    sounds: [[0.3, 'roar'], [0.5, 'boom'], [1.2, 'boom'], [1.8, 'boom'], [2.6, 'boom'], [4.2, 'shine'], [15.6, 'hit']],
    shots: [
      { until: 4.1, camera: dolly([118.5, 1.6, 3.2], [119.6, 1.3, 2.6], [129.5, 2.4, 0], [129.5, 1.4, 0], 46),
        act: (s, _k, t) => {
          const fall = min(1, max(0, (t - 1.7) / 1.3)) ** 2;
          s.put('boss', 130, 0, PI, { windup: t < 1.7, tilt: fall * 1.35, y: -fall * 1.1 });
          s.put('gael', 121.2, -1.8, 0); s.put('gil', 121, 0.2, 0);
          ([[0.5, 129, 3, 0.7, 2.2], [1.2, 130, 2, -1, 2.4], [1.8, 129.6, 3.4, 0.2, 3], [2.6, 131.5, 1, 0.5, 4.2], [2.9, 132, 1, -1.4, 3]] as const).forEach(([at, x, y, z, size]) => s.once(at, `b${at}`, () => s.explode(x, y, z, size)));
        } },
      { until: 7.75, camera: (k) => { const a = 2.6 + k * 0.6; return { at: [129 + cos(a) * 4.4, 1.3 + k * 0.3, sin(a) * 4.4], look: [129, 1.6, 0], fov: 38 }; }, act: (s, _k, t) => s.core(129, 1.7 + 0.08 * sin(t * 2), 0, 1) },
      { until: 10.15, camera: dolly([128.1, 1.45, -1.5], [127.9, 1.45, -1.25], [126, 1.3, -0.35], [126, 1.32, -0.35], 38),
        act: (s, _k, t) => { s.put('gael', 126, -0.8, 0.15); s.put('gil', 125.8, 0.7, 0); s.core(127.15, 1.05 + 0.03 * sin(t * 2), 0.15, 0.32); } },
      { until: 15.65, camera: dolly([127.9, 1.45, 1.5], [127.5, 1.45, 1.15], [126, 1.36, 0.5], [126, 1.4, 0.62], 36),
        act: (s, _k, t) => { s.put('gil', 126, 0.7, -0.1); s.put('gael', 125.5, -0.8, 0.15); s.core(127, 1.02 + 0.03 * sin(t * 2), -0.2, 0.32); } },
      { until: 18.5, camera: (k, t) => { const x = 128 + (t - 15.6) * 1.7; return { at: [123.5, 1.8 + k * 2, 0.4], look: [x + 6, 2.2, 0], fov: 40 }; },
        act: (s, _k, t) => { const x = 128 + (t - 15.6) * 1.7; s.put('gael', x, -0.8, 0, { moving: true }); s.put('gil', x, 0.8, 0, { moving: true }); } },
    ],
  },
  {
    id: 'bootcamp', level: 'bootcamp', seconds: 18, mood: 'drill',
    title: { from: 0.6, to: 3.4, text: 'ENTRENAMIENTO', sub: 'TRES PRUEBAS  /  UN CRONÓMETRO' },
    goal: { from: 15.2, label: 'OBJETIVO', text: 'SUPERA TU MEJOR TIEMPO' },
    cast: { gael: 'gael', gil: 'gilbertito', a: 'grunt', b: 'gunner', c: 'grunt' },
    lines: [
      { from: 3.7, to: 7.6, who: 'COMANDANTE', text: 'Primero, corran: salten los troncos y rodeen los muros.' },
      { from: 7.8, to: 11.2, who: 'COMANDANTE', text: 'Después, trepen: avancen contra las cuerdas.' },
      { from: 11.6, to: 15.05, who: 'COMANDANTE', text: 'Al final, peleen: derroten a todos los soldados.' },
    ],
    sounds: [[0.5, 'hit'], [3.6, 'hit'], [7.6, 'hit'], [11.5, 'hit'], [12, 'shots'], [12.8, 'shots'], [13.5, 'boom'], [14, 'shots'], [15.1, 'shine']],
    shots: [
      { until: 3.6, camera: dolly([-3, 7.5, 5], [2, 6, 3.5], [22, 0.5, 0], [30, 0.5, 0], 42), act: (s) => { s.put('gael', 6, -1.2, 0); s.put('gil', 6, 1.2, 0); } },
      { until: 7.6, camera: (_k, t) => { const x = 7 + (t - 3.6) * 3.7; return { at: [x - 4.4, 2, 3.4], look: [x + 2.6, 1.1, -0.2], fov: 44 }; },
        act: (s, _k, t) => ([['gael', -1.1, 0], ['gil', 1.1, -0.7]] as const).forEach(([who, z, back]) => { const x = 7 + (t - 3.6) * 3.7 + back; const y = max(0, ...[13, 18].map((log) => 1.35 * (1 - ((x - log) / 1.9) ** 2))); s.put(who, x, z, 0, { moving: true, y, airborne: y > 0 }); }) },
      { until: 11.4, camera: dolly([44.6, 1.5, 3.4], [45.4, 2, 3], [49.4, 1.7, 0], [49.4, 2.4, 0], 42),
        act: (s, _k, t) => { const y = (from: number) => min(1.75, max(0, (t - from) * 0.55)); s.put('gael', 48.95, -1, 0, { climbing: true, y: y(7.7), moving: true }); s.put('gil', 48.95, 1, 0, { climbing: true, y: y(8.1), moving: true }); } },
      { until: 15.1, camera: dolly([77, 2.3, 3.1], [78, 2, 2.4], [88, 1.2, 0], [88, 1.2, 0], 42),
        act: (s, _k, t) => {
          s.put('gael', 81, -1.1, 0, { crouch: t < 12.2 }); s.put('gil', 80.8, 1.1, 0);
          s.put('a', 91, 0.6, PI); s.put('b', 92, -2, PI); s.put('c', 92, 2.4, PI);
          for (const at of every(12, 14.8, 0.18)) s.once(at, `s${at}`, () => { s.shoot(0, [81.9, 1.25, -1], [91, 1.3, -1 + sin(at * 9)]); s.shoot(1, [81.7, 1.25, 1.2], [91, 1.2, 1.4]); });
          s.once(13.5, 'boom', () => s.explode(92, 0.8, 2.2, 1.8));
        } },
      { until: 18, camera: dolly([83.6, 1.3, -0.7], [84.4, 1.35, -0.3], [81, 1.2, 0], [81, 1.2, 0], 38), act: (s) => { s.put('gael', 81, -0.65, 0.05); s.put('gil', 81, 0.65, -0.05); } },
    ],
  },
];

function guards(s: Stage, t: number): void {
  s.put('gen', 63, 0, PI);
  s.beam(63, 0, 0.8 + 0.2 * sin(t * 9));
  s.put('a', 60.3, -2.7, PI + 0.25 * sin(t * 0.7)); s.put('b', 60.6, 2.9, PI - 0.3 * sin(t * 0.6)); s.put('c', 65.5, 3.2, PI);
}
