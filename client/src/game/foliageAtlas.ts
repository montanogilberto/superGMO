/**
 * Leaves painted in code on one picture with four squares: leafy branch, fern frond, grass tuft, and four single leaves.
 * RGB multiplies the plant's colour, A cuts the shape out. No three.js here: it runs in `textures.worker.ts`.
 */
export const CELL = { branch: [0, 0], fern: [1, 0], tuft: [0, 1], leaves: [1, 1] } as const;

export function foliagePixels(n: number): Uint8Array<ArrayBuffer> {
  const c = n / 2;
  const rgba = new Float32Array(n * n * 4);
  // Transparent pixels keep a leaf colour, or small mipmaps would show dark outlines.
  for (let i = 0; i < n * n; i++) { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 0.6; }
  let seed = 4711;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  /** A leaf from (x, y) towards `angle`, in units of the square; `bend` curves it. Stays inside its own square. */
  const leaf = (cell: readonly [number, number], x: number, y: number, angle: number, length: number, width: number, tone: number, bend = 0, veins = true, warm = 0) => {
    const ox = cell[0] * c; const oy = cell[1] * c;
    const cos = Math.cos(angle); const sin = Math.sin(angle);
    // Only the strip around the leaf: scanning a square instead takes seconds.
    const pad = Math.abs(bend) * length + width + 1 / c;
    const tipX = x + cos * length; const tipY = y + sin * length;
    const x0 = Math.max(2, Math.floor((Math.min(x, tipX) - pad) * c)); const x1 = Math.min(c - 3, Math.ceil((Math.max(x, tipX) + pad) * c));
    const y0 = Math.max(2, Math.floor((Math.min(y, tipY) - pad) * c)); const y1 = Math.min(c - 3, Math.ceil((Math.max(y, tipY) + pad) * c));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const dx = (i + 0.5) / c - x; const dy = (j + 0.5) / c - y;
      const u = (dx * cos + dy * sin) / length;
      if (u < 0 || u > 1) continue;
      const v = dy * cos - dx * sin - bend * length * u * u;
      if (Math.abs(v) > width + 1 / c) continue;
      const half = width * Math.sin(Math.PI * Math.min(1, u ** 0.75)) ** 0.8;
      const cover = Math.min(1, Math.max(0, (half - Math.abs(v)) * c + 0.5));
      if (cover <= 0) continue;
      const side = v / (half + 1e-6);
      let t = tone * (0.8 + 0.25 * u + (side > 0 ? 0.08 : -0.06));
      if (veins) t *= (Math.abs(v) * c < 0.9 ? 1.25 : 1) * (0.94 + 0.1 * Math.sin((u * 9 - Math.abs(side) * 1.6) * Math.PI * 2) * Math.abs(side));
      const k = ((oy + j) * n + ox + i) * 4;
      rgba[k] = rgba[k]! + (t * (1 + warm) - rgba[k]!) * cover;
      rgba[k + 1] = rgba[k + 1]! + (t - rgba[k + 1]!) * cover;
      rgba[k + 2] = rgba[k + 2]! + (t * (1 - warm) - rgba[k + 2]!) * cover;
      rgba[k + 3] = Math.max(rgba[k + 3]!, cover);
    }
  };

  // Branch: leaves from the back (dark) to the front (light), all pointing away from the middle.
  for (let i = 0; i < 46; i++) {
    const front = i / 46;
    const a = rand() * Math.PI * 2; const r = (1 - front) * 0.24 + rand() * 0.1;
    leaf(CELL.branch, 0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r, a + (rand() - 0.5) * 0.9, 0.15 + rand() * 0.09, 0.034 + rand() * 0.016, 0.42 + front * 0.42 + rand() * 0.1, (rand() - 0.5) * 0.35, true, rand() * 0.1);
  }
  // Fern: pairs of narrow leaflets along a stem that grows upwards.
  leaf(CELL.fern, 0.5, 0.01, Math.PI / 2, 0.97, 0.011, 0.55, 0, false);
  for (let i = 0; i < 19; i++) {
    const u = 0.07 + (i / 19) * 0.89;
    const length = 0.44 * Math.sin(Math.PI * Math.min(1, 0.2 + u * 0.8)) ** 0.7 + 0.03;
    for (const side of [-1, 1]) leaf(CELL.fern, 0.5, u, Math.PI / 2 - side * (1.2 - u * 0.45), length, 0.015, 0.6 + rand() * 0.25, side * 0.12, false, 0.05);
  }
  // Tuft: blades from one root.
  for (let i = 0; i < 26; i++) {
    const lean = (rand() - 0.5) * 1.3;
    leaf(CELL.tuft, 0.5 + (rand() - 0.5) * 0.34, 0.01, Math.PI / 2 - lean * 0.55, 0.5 + rand() * 0.42, 0.013 + rand() * 0.009, 0.48 + (i / 26) * 0.35 + rand() * 0.1, -lean * 0.3, false, rand() * 0.12);
  }
  // Single leaves, one per quarter.
  for (let i = 0; i < 4; i++) leaf(CELL.leaves, (i % 2) * 0.5 + 0.05, (i >> 1) * 0.5 + 0.25, 0, 0.4, [0.07, 0.11, 0.14, 0.09][i]!, 0.75, [0.1, 0, -0.1, 0.2][i]!, true, 0);

  const out = new Uint8Array(rgba.length); // a plain loop: `Uint8Array.from` with a function is many times slower
  for (let i = 0; i < out.length; i++) out[i] = Math.min(255, Math.max(0, rgba[i]! * 255));
  return out;
}
