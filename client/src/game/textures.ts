import { foliagePixels } from './foliageAtlas';

/**
 * Surface detail made in code: nothing to download, and every texture repeats without a seam.
 * One texture holds everything a surface needs: RG = normal, B = roughness, A = brightness (0.5 = unchanged).
 */
export const SURFACE_KINDS = ['dirt', 'grass', 'moss', 'bark', 'wood', 'stone', 'sand', 'snow', 'metal', 'asphalt', 'flesh'] as const;
export type SurfaceKind = (typeof SURFACE_KINDS)[number];

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const wrap = (i: number, n: number) => ((i % n) + n) % n;
const fade = (t: number) => t * t * (3 - 2 * t);
const step = (a: number, b: number, x: number) => fade(Math.min(1, Math.max(0, (x - a) / (b - a))));

/** Smooth noise, 0..1, over u, v in 0..1; repeats after `nu` x `nv` cells. */
function noise(u: number, v: number, nu: number, nv: number, seed: number): number {
  const x = u * nu; const y = v * nv;
  const xi = Math.floor(x); const yi = Math.floor(y);
  const fx = fade(x - xi); const fy = fade(y - yi);
  const x0 = wrap(xi, nu); const x1 = wrap(xi + 1, nu); const y0 = wrap(yi, nv); const y1 = wrap(yi + 1, nv);
  const a = hash(x0, y0, seed); const b = hash(x1, y0, seed); const c = hash(x0, y1, seed); const d = hash(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
function fbm(u: number, v: number, nu: number, nv: number, octaves: number, seed: number): number {
  let sum = 0; let amp = 0.5; let total = 0;
  for (let i = 0; i < octaves; i++) { sum += noise(u, v, nu << i, nv << i, seed + i) * amp; total += amp; amp *= 0.55; }
  return sum / total;
}
/** Distance to the nearest and second nearest scattered point, in cells. */
function cells(u: number, v: number, n: number, seed: number): { near: number; second: number; id: number } {
  const x = u * n; const y = v * n; const xi = Math.floor(x); const yi = Math.floor(y);
  let near = 9; let second = 9; let id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = wrap(xi + i, n); const cy = wrap(yi + j, n);
    const d = Math.sqrt((xi + i + hash(cx, cy, seed) - x) ** 2 + (yi + j + hash(cx, cy, seed + 1) - y) ** 2);
    if (d < near) { second = near; near = d; id = hash(cx, cy, seed + 2); } else if (d < second) second = d;
  }
  return { near, second, id };
}

interface Texel { height: number; tone: number; rough: number }
/** `relief` is how strongly height turns into slope. */
const RECIPES: Record<Exclude<SurfaceKind, 'grass'>, { relief: number; at(u: number, v: number): Texel }> = {
  dirt: { relief: 5, at(u, v) {
    const soil = fbm(u, v, 13, 13, 5, 11);
    const c = cells(u + (noise(u, v, 40, 40, 7) - 0.5) * 0.02, v, 15, 31);
    const size = Math.max(0, c.id - 0.78) * 1.5; // most cells have no pebble, the rest vary in size
    const pebble = size > 0 ? 1 - step(size * 0.5, size, c.near) : 0;
    return { height: soil * 0.75 + pebble * 0.25, tone: soil + pebble * (hash(Math.floor(c.id * 9999), 1, 9) - 0.45) * 0.4, rough: 0.95 - pebble * 0.2 };
  } },
  moss: { relief: 5, at(u, v) {
    const lumps = 1 - Math.min(1, cells(u + noise(u, v, 9, 9, 5) * 0.03, v, 15, 51).near);
    const fuzz = fbm(u, v, 34, 34, 3, 61);
    return { height: lumps * 0.6 + fuzz * 0.4, tone: lumps * 0.55 + fuzz * 0.6, rough: 0.97 };
  } },
  bark: { relief: 7, at(u, v) {
    const bend = (fbm(u, v, 4, 4, 3, 71) - 0.5) * 0.16;
    const ridge = 1 - Math.abs(noise(u + bend, v, 11, 3, 81) * 2 - 1);
    const plate = Math.min(1, ridge * 1.25) * (0.7 + 0.3 * step(0.25, 0.5, noise(u + bend, v, 9, 12, 91)));
    const fine = fbm(u, v, 40, 10, 3, 95);
    return { height: plate * 0.8 + fine * 0.2, tone: plate * 0.75 + fine * 0.35, rough: 0.98 - plate * 0.14 };
  } },
  wood: { relief: 4, at(u, v) {
    const row = Math.floor(v * 4); const inRow = v * 4 - row;
    const gap = Math.min(inRow, 1 - inRow);
    const shade = hash(row, 3, 101);
    const lines = fbm(u + shade, v + (noise(u, v, 5, 8, 103) - 0.5) * 0.02, 3, 48, 3, 107);
    const crack = step(0.72, 0.8, noise(u + shade, v, 5, 56, 109));
    const board = step(0.015, 0.07, gap);
    return { height: board * 0.75 + lines * 0.25 - crack * 0.18, tone: (0.35 + lines * 0.6 + shade * 0.25 - crack * 0.3) * (0.25 + 0.75 * board), rough: 0.72 + lines * 0.25 };
  } },
  stone: { relief: 5, at(u, v) {
    const c = cells(u + (fbm(u, v, 5, 5, 3, 121) - 0.5) * 0.14, v + (fbm(u, v, 5, 5, 3, 131) - 0.5) * 0.14, 4, 141);
    const crack = 1 - step(0.01, 0.07, c.second - c.near);
    const grain = fbm(u, v, 9, 9, 5, 151);
    return { height: grain * 0.6 - crack * 0.35 + c.id * 0.1, tone: grain * 0.9 - crack * 0.35 + c.id * 0.2, rough: 0.9 - grain * 0.15 };
  } },
  /** Wind ripples. */
  sand: { relief: 5, at(u, v) {
    const bend = (fbm(u, v, 3, 3, 3, 171) - 0.5) * 0.22;
    const ripple = 0.5 + 0.5 * Math.sin((v + bend) * Math.PI * 2 * 18);
    const grains = fbm(u, v, 60, 60, 3, 181);
    return { height: ripple * 0.7 + grains * 0.3, tone: ripple * 0.5 + grains * 0.5 + fbm(u, v, 5, 5, 3, 185) * 0.6, rough: 0.96 };
  } },
  /** Soft drifts with sparkling crystals. */
  snow: { relief: 4, at(u, v) {
    const drift = fbm(u, v, 6, 6, 4, 191);
    const fine = noise(u, v, 90, 90, 197);
    return { height: drift * 0.85 + fine * 0.15, tone: drift * 0.7 + fine * 0.2, rough: 0.9 - (noise(u, v, 128, 128, 199) > 0.86 ? 0.5 : 0) };
  } },
  /** Riveted plates, scratched. */
  metal: { relief: 3, at(u, v) {
    const x = u * 2; const y = v * 2; const fx = x - Math.floor(x); const fy = y - Math.floor(y);
    const gap = Math.min(fx, 1 - fx, fy, 1 - fy);
    const plate = step(0.006, 0.022, gap);
    const cx = Math.min(fx, 1 - fx) - 0.07; const cy = Math.min(fy, 1 - fy) - 0.07;
    const rivet = 1 - step(0.012, 0.02, Math.hypot(cx, cy));
    const own = hash(Math.floor(x), Math.floor(y), 201);
    const scratch = fbm(u, v, 4, 90, 3, 203); const rust = step(0.55, 0.8, fbm(u, v, 7, 7, 4, 207));
    return { height: plate * 0.7 + rivet * 0.3 - rust * 0.05, tone: plate * 0.7 + own * 0.25 + scratch * 0.4 - rust * 0.45 + rivet * 0.2, rough: 0.42 + scratch * 0.2 + rust * 0.4 };
  } },
  asphalt: { relief: 4, at(u, v) {
    const grit = cells(u, v, 64, 211);
    const c = cells(u + (fbm(u, v, 6, 6, 3, 213) - 0.5) * 0.12, v + (fbm(u, v, 6, 6, 3, 215) - 0.5) * 0.12, 3, 217);
    const crack = (1 - step(0.004, 0.022, c.second - c.near)) * step(0.4, 0.6, noise(u, v, 4, 4, 219));
    const stain = fbm(u, v, 4, 4, 4, 221);
    return { height: (1 - grit.near) * 0.6 - crack * 0.6, tone: grit.id * 0.35 + stain * 0.7 - crack * 0.7, rough: 0.95 - step(0.6, 0.8, stain) * 0.3 };
  } },
  /** Veins and pores. */
  flesh: { relief: 6, at(u, v) {
    const c = cells(u + (fbm(u, v, 4, 4, 3, 231) - 0.5) * 0.2, v + (fbm(u, v, 4, 4, 3, 233) - 0.5) * 0.2, 7, 235);
    const web = 1 - step(0.02, 0.2, c.second - c.near);
    const lump = 1 - Math.min(1, c.near); const fuzz = fbm(u, v, 24, 24, 3, 237);
    return { height: lump * 0.5 + web * 0.35 + fuzz * 0.15, tone: lump * 0.4 + web * 0.45 + fuzz * 0.4, rough: 0.7 - web * 0.35 };
  } },
};

/** One number per pixel and property: far faster than one object per pixel. */
interface Layers { height: Float32Array; tone: Float32Array; rough: Float32Array }

/** Grass is drawn blade by blade. */
function drawGrass(n: number, { height, tone, rough }: Layers): void {
  height.fill(0); tone.fill(0.05); rough.fill(0.95);
  const blades = 5200;
  for (let b = 0; b < blades; b++) {
    const layer = b / blades;
    const a = hash(b, 1, 161) * Math.PI * 2; const len = n * (0.035 + hash(b, 2, 161) * 0.05); const wide = n / 512 * (1.3 + hash(b, 3, 161));
    const x0 = hash(b, 4, 161) * n; const y0 = hash(b, 5, 161) * n; const bend = (hash(b, 6, 161) - 0.5) * 1.2; const own = hash(b, 7, 161);
    for (let s = 0; s <= len; s += 0.6) {
      const k = s / len; const dir = a + bend * k; const cos = Math.cos(dir); const sin = Math.sin(dir);
      const x = x0 + cos * s; const y = y0 + sin * s; const w = wide * (1 - k * 0.85);
      for (let o = -Math.ceil(w); o <= Math.ceil(w); o++) {
        if (Math.abs(o) > w + 0.3) continue;
        const i = wrap(Math.round(y + cos * o), n) * n + wrap(Math.round(x - sin * o), n);
        height[i] = 0.25 + layer * 0.5 + (1 - Math.abs(o) / (w + 1)) * 0.25; tone[i] = 0.2 + layer * 0.35 + own * 0.3 + k * 0.15; rough[i] = 0.8;
      }
    }
  }
}

/** Everything the workers can paint. `foliage` is twice as large: it holds four pictures. */
export type PaintKind = SurfaceKind | 'foliage';
export const paintPixels = (kind: PaintKind, n: number) => (kind === 'foliage' ? foliagePixels(n * 2) : surfacePixels(kind, n));

/** The pixels of one surface, `n` x `n`, RGBA. Takes a while: normally runs in `textures.worker.ts`. */
export function surfacePixels(kind: SurfaceKind, n: number): Uint8Array<ArrayBuffer> {
  const { height, tone, rough }: Layers = { height: new Float32Array(n * n), tone: new Float32Array(n * n), rough: new Float32Array(n * n) };
  if (kind === 'grass') drawGrass(n, { height, tone, rough });
  else {
    const { at } = RECIPES[kind];
    for (let i = 0; i < n * n; i++) { const t = at((i % n) / n, Math.floor(i / n) / n); height[i] = t.height; tone[i] = t.tone; rough[i] = t.rough; }
  }
  const k = (kind === 'grass' ? 3 : RECIPES[kind].relief) * n / 512;

  // Same average brightness and contrast for all, so a texture never changes the colour of its material, only breaks it up.
  let mean = 0; for (const t of tone) mean += t; mean /= tone.length;
  let dev = 0; for (const t of tone) dev += (t - mean) ** 2; dev = Math.sqrt(dev / tone.length) || 1;

  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const row = y * n; const i = row + x;
    const dx = (height[row + wrap(x - 1, n)]! - height[row + wrap(x + 1, n)]!) * k;
    const dy = (height[wrap(y - 1, n) * n + x]! - height[wrap(y + 1, n) * n + x]!) * k;
    const l = Math.sqrt(dx * dx + dy * dy + 1);
    data[i * 4] = (dx / l) * 127 + 128;
    data[i * 4 + 1] = (dy / l) * 127 + 128;
    data[i * 4 + 2] = rough[i]! * 255;
    data[i * 4 + 3] = Math.min(255, Math.max(0, (0.5 + ((tone[i]! - mean) / dev) * 0.15) * 255));
  }
  return data;
}
