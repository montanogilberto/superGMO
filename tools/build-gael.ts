/**
 * Turns the printable model (one grey figure in 20 loose parts) into the game character: painted, with a skeleton, as GLB.
 *   npm run build:gael
 * Source: millimetres, Z up, facing -Y. Result: metres, Y up, facing +X, feet at y = 0.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

type V3 = [number, number, number];
const root = join(import.meta.dirname, '..');
const SOURCE = join(root, 'tools/models/gael-soldier.3mf');
const TARGET = join(root, 'client/src/assets/gael-soldier.glb');
const HEIGHT = 1.78;
const SCALE = HEIGHT / 150;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- skeleton (positions in source millimetres; +X is his left)

const BONES: { name: string; parent: number; at: V3 }[] = [
  { name: 'hips', parent: -1, at: [0, 0, 74] },
  { name: 'torso', parent: 0, at: [0, 1, 82] },
  { name: 'head', parent: 1, at: [1, 2, 124] },
  { name: 'upperArmL', parent: 1, at: [17, 1.5, 111] },
  { name: 'forearmL', parent: 3, at: [22.5, 3, 95] },
  { name: 'handL', parent: 4, at: [20.5, -4, 75.5] },
  { name: 'upperArmR', parent: 1, at: [-17, 1.5, 111] },
  { name: 'forearmR', parent: 6, at: [-22.5, 3, 95] },
  { name: 'handR', parent: 7, at: [-20.5, -4, 75.5] },
  { name: 'thighL', parent: 0, at: [7.5, 1, 72] },
  { name: 'shinL', parent: 9, at: [8.5, 0, 40] },
  { name: 'thighR', parent: 0, at: [-8, 1, 72] },
  { name: 'shinR', parent: 11, at: [-9, 0, 40] },
];
const bone = (name: string) => BONES.findIndex((b) => b.name === name);

type Weights = [bone: number, weight: number][];
const rigid = (name: string) => (): Weights => [[bone(name), 1]];
const arm = (side: 'L' | 'R') => ([, , z]: V3): Weights => { const f = smooth(99, 91, z); return [[bone(`upperArm${side}`), 1 - f], [bone(`forearm${side}`), f]]; };
/** Trousers are a single piece: hips above, then each leg, then below the knee. */
const trousers = ([x, , z]: V3): Weights => {
  const leg = smooth(79, 66, z);
  const shin = smooth(45, 35, z);
  const left = z < 55 ? Number(x > 0) : smooth(-2, 2, x);
  return [[bone('hips'), 1 - leg], ...(['L', 'R'] as const).flatMap((s): Weights => { const w = leg * (s === 'L' ? left : 1 - left); return [[bone(`thigh${s}`), w * (1 - shin)], [bone(`shin${s}`), w * shin]]; })];
};

// ---------------------------------------------------------------- paint

const C = {
  skin: 0xd9a27a, lips: 0xb9745c, eye: 0x2b1c14, hair: 0x2a1c14, frame: 0x14171a,
  camo: [0x66704a, 0x4c5a38, 0x7d7a55], shirt: 0x59633f, vest: 0x2f66b0, pouch: 0x37422f, belt: 0x2a2f28, pad: 0x2f3630, boot: 0x6b4f35, radio: 0x1b1f22, blue: 0x3b8cff,
};
type Paint = (centre: V3) => number;
const flat = (c: number): Paint => () => c;
/** Three blended tones in soft patches a few centimetres wide. */
const camo: Paint = ([x, y, z]) => {
  const n = Math.sin(x * 0.42 + Math.sin(z * 0.31) * 1.7) + Math.sin(z * 0.37 + Math.sin(y * 0.45 + x * 0.2) * 1.9);
  return C.camo[n > 0.75 ? 2 : n < -0.45 ? 1 : 0]!;
};
const sleeve: Paint = (c) => (c[2] > 100.5 && c[2] < 104.5 ? C.blue : camo(c));
const legs: Paint = (c) => (c[1] < -1.5 && c[2] > 32 && c[2] < 47 ? C.pad : camo(c));
const head: Paint = ([x, y, z]) => {
  const side = Math.abs(x - 1);
  if (z > 133.9 && z < 138.1 && y < -10.3 && (side > 1.6 || z > 136.4)) return C.frame;
  if (z > 135.9 && z < 137.5 && y < 1.6 && side > 6.9 && y > -10.5) return C.frame;
  const hairline = z > 143.2 || (z > 137.3 && y > -2.4 - (z - 137.3) * 0.62) || (y > 1.9 && z > 131 - (y - 1.9) * 0.6);
  if (hairline) return C.hair;
  if (z > 135 && z < 136.9 && y < -6.5 && Math.abs(side - 3.6) < 0.8) return C.eye;
  if (z > 129.3 && z < 130.9 && y < -9.4 && side < 2.6) return C.lips;
  return C.skin;
};

/** Source object id → colour and bones. */
const PARTS: Record<string, [Paint, (p: V3) => Weights]> = {
  2: [legs, trousers],
  3: [sleeve, arm('L')], 4: [sleeve, arm('R')],
  5: [flat(C.boot), rigid('shinL')], 14: [flat(C.boot), rigid('shinR')],
  6: [flat(C.pouch), rigid('hips')], 21: [flat(C.radio), rigid('hips')], 20: [flat(C.belt), rigid('hips')],
  7: [flat(C.skin), rigid('handL')], 19: [flat(C.skin), rigid('handR')],
  8: [flat(C.pouch), rigid('torso')], 11: [flat(C.radio), rigid('torso')], 13: [flat(C.radio), rigid('torso')], 17: [flat(C.pouch), rigid('torso')],
  9: [camo, rigid('torso')], 10: [camo, rigid('torso')], 12: [flat(C.shirt), rigid('torso')], 18: [flat(C.shirt), rigid('torso')],
  15: [flat(C.vest), rigid('torso')],
  16: [head, rigid('head')],
};

// ---------------------------------------------------------------- build

const toGame = ([x, y, z]: V3): V3 => [-y * SCALE, z * SCALE, -x * SCALE];
const linear = (c: number) => { const s = c / 255; return Math.round(255 * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)); };

const position: number[] = [];
const color: number[] = [];
const joints: number[] = [];
const weights: number[] = [];
const index: number[] = [];

function addVertex(p: V3, paint: number, w: Weights): number {
  position.push(...toGame(p));
  color.push(linear(paint >> 16), linear((paint >> 8) & 255), linear(paint & 255), 255);
  const top = w.filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((s, [, v]) => s + v, 0);
  const bytes = top.map(([, v]) => Math.round((v / sum) * 255));
  bytes[0]! += 255 - bytes.reduce((a, b) => a + b, 0);
  for (let i = 0; i < 4; i++) { joints.push(top[i]?.[0] ?? 0); weights.push(bytes[i] ?? 0); }
  return position.length / 3 - 1;
}

const xml = execFileSync('unzip', ['-p', SOURCE, '3D/3DModel.model'], { maxBuffer: 64 * 1024 * 1024 }).toString();
const attr = (tag: string, name: string) => Number(new RegExp(`\\b${name}\\s*=\\s*"([^"]+)"`).exec(tag)![1]);
for (const [, id, body] of xml.matchAll(/<object id="(\d+)"[^>]*>([\s\S]*?)<\/object>/g)) {
  if (!body!.includes('<mesh>')) continue;
  const [paint, skin] = PARTS[id!] ?? (() => { throw new Error(`Unknown part ${id}`); })();
  const points = [...body!.matchAll(/<vertex\b[^>]*>/g)].map(([t]): V3 => [attr(t, 'x'), attr(t, 'y'), attr(t, 'z')]);
  const seen = new Map<string, number>();
  for (const [t] of body!.matchAll(/<triangle\b[^>]*>/g)) {
    const corners = (['v1', 'v2', 'v3'] as const).map((k) => points[attr(t, k)]!);
    const c = paint([0, 1, 2].map((i) => (corners[0]![i]! + corners[1]![i]! + corners[2]![i]!) / 3) as V3);
    for (const p of corners) {
      const key = `${p.join()}|${c}`;
      let v = seen.get(key);
      if (v === undefined) seen.set(key, v = addVertex(p, c, skin(p)));
      index.push(v);
    }
  }
}

// ---------------------------------------------------------------- GLB

const vertices = position.length / 3;
if (vertices > 65535) throw new Error('Too many vertices for 16-bit indices');
const world = BONES.map((b) => toGame(b.at));
const views = [
  { data: new Float32Array(position), componentType: 5126, type: 'VEC3', count: vertices, target: 34962 },
  { data: new Uint8Array(color), componentType: 5121, type: 'VEC4', count: vertices, target: 34962, normalized: true },
  { data: new Uint8Array(joints), componentType: 5121, type: 'VEC4', count: vertices, target: 34962 },
  { data: new Uint8Array(weights), componentType: 5121, type: 'VEC4', count: vertices, target: 34962, normalized: true },
  { data: new Uint16Array(index), componentType: 5123, type: 'SCALAR', count: index.length, target: 34963 },
  { data: new Float32Array(world.flatMap(([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1])), componentType: 5126, type: 'MAT4', count: BONES.length },
];
const pad = (b: Buffer, fill = 0) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
const chunks = views.map((v) => pad(Buffer.from(v.data.buffer)));
let offset = 0;
const bufferViews = chunks.map((c, i) => { const v = { buffer: 0, byteOffset: offset, byteLength: c.length, ...(views[i]!.target ? { target: views[i]!.target } : {}) }; offset += c.length; return v; });
const bounds = (f: (...n: number[]) => number) => [0, 1, 2].map((a) => { let r = position[a]!; for (let i = a; i < position.length; i += 3) r = f(r, position[i]!); return Math.fround(r); });
const json = {
  asset: { version: '2.0', generator: 'superGMO build-gael' }, scene: 0, scenes: [{ nodes: [0, 1] }],
  nodes: [
    { name: 'gael', mesh: 0, skin: 0 },
    ...BONES.map((b, i) => {
      const from = b.parent < 0 ? [0, 0, 0] : world[b.parent]!;
      const children = BONES.flatMap((c, j) => (c.parent === i ? [j + 1] : []));
      return { name: b.name, translation: world[i]!.map((n, a) => n - from[a]!), ...(children.length ? { children } : {}) };
    }),
  ],
  skins: [{ joints: BONES.map((_, i) => i + 1), skeleton: 1, inverseBindMatrices: 5 }],
  materials: [{ name: 'gael', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.85 } }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, COLOR_0: 1, JOINTS_0: 2, WEIGHTS_0: 3 }, indices: 4, material: 0 }] }],
  accessors: views.map(({ componentType, type, count, normalized }, i) => ({ bufferView: i, componentType, type, count, ...(normalized ? { normalized } : {}), ...(i === 0 ? { min: bounds(Math.min), max: bounds(Math.max) } : {}) })),
  bufferViews, buffers: [{ byteLength: offset }],
};
const chunk = (type: number, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
const content = Buffer.concat([chunk(0x4e4f534a, pad(Buffer.from(JSON.stringify(json)), 0x20)), chunk(0x004e4942, Buffer.concat(chunks))]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(content.length + 12, 8);
writeFileSync(TARGET, Buffer.concat([header, content]));
console.log(`${TARGET}: ${vertices} vertices, ${index.length / 3} triangles, ${Math.round((content.length + 12) / 1024)} KB`);
