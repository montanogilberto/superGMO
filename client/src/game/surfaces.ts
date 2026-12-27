import { BoxGeometry, BufferAttribute, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, Vector4, type Texture } from 'three';
import { CONTACT_AREA } from './contact';
import type { Graphics } from './graphics';
import { foliageMaterial } from './foliage';
import { paintPixels, type PaintKind, type SurfaceKind } from './textures';

/** Kept between matches. Key: kind and size. */
const pixels = new Map<string, Uint8Array<ArrayBuffer>>();

function paint(kind: PaintKind, size: number): Promise<void> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./textures.worker.ts', import.meta.url), { type: 'module' });
    const done = () => { worker.terminate(); resolve(); };
    worker.onmessage = (e: MessageEvent<Uint8Array<ArrayBuffer>>) => { pixels.set(kind + size, e.data); done(); };
    worker.onerror = done; // `texture()` then paints it itself, at the cost of a pause
    worker.postMessage({ kind, size });
  });
}

/** Paints textures in the background, so the loading screen keeps moving. */
export async function loadSurfaces(size: number, kinds: readonly PaintKind[]): Promise<void> {
  await Promise.all(kinds.filter((k) => !pixels.has(k + size)).map((k) => paint(k, size)));
}

const HEAD = /* glsl */`
  varying vec3 vSurf;
  varying float vRise;
  uniform float uGrain, uBump, uGloss, uContact;
  const vec3 CONTACT_DARK = vec3(0.09, 0.13, 0.11);
  vec3 surfBump = vec3(0.0);
  float surfRough = 1.0;
  float tone(float a) { return max(0.0, 1.0 + (a * 2.0 - 1.0) * uGrain); }
`;

/** Two kinds of ground that melt into each other. */
export interface GroundSpec {
  path: { kind: SurfaceKind; color: number; scale: number };
  side: { kind: SurfaceKind; color: number; scale: number };
  /** Colour of the side ground far away. */
  far: number;
  /** Half the width of the path, and how much it winds. */
  width: number; wind: number;
  /** How ragged the border between both is: 0..1. */
  ragged?: number;
  /** Shiny puddles: 0..1. */
  wet?: number;
}

export interface Look {
  kind: SurfaceKind;
  /** Texture repeats per world unit. */
  scale: number;
  /** `world`: scenery that never moves. `local`: follows the object's own axes (bark along a fallen log). */
  space: 'world' | 'local';
  /** Moss growing on faces that look up: 0..1. */
  moss?: number;
  /** Snow, sand or slime can settle too. */
  mossColor?: number;
  /** What settles. */
  mossKind?: SurfaceKind;
  /** No texture at all. */
  plain?: boolean;
  /** Cut wood on the ends of a log. */
  cutEnds?: boolean;
  /** Too small to be darker at its foot than at its top. */
  small?: boolean;
  /** Pale worn edges; needs a geometry from `wornBox`. */
  worn?: boolean;
}

/** Box that knows its own size, so its material can tell where the edges are. */
export function wornBox(w: number, h: number, d: number): BoxGeometry {
  const g = new BoxGeometry(w, h, d);
  const half = new Float32Array(g.getAttribute('position').count * 3);
  for (let i = 0; i < half.length; i += 3) half.set([w / 2, h / 2, d / 2], i);
  g.setAttribute('half3', new BufferAttribute(half, 3));
  return g;
}

/** Adds procedural detail to the standard material. Faces are flat, so each one needs a single projection (one texture read), not three. */
export class Surfaces {
  private readonly shared = { uGrain: { value: 1 }, uBump: { value: 1 }, uGloss: { value: 1 }, uContact: { value: 1 } };
  private readonly made = new Map<SurfaceKind, Texture>();
  private leaves: MeshStandardMaterial | null = null;
  private readonly size: number;
  private readonly anisotropy: number;
  constructor(size: number, anisotropy: number) { this.size = size; this.anisotropy = anisotropy; }

  apply(g: Graphics): void {
    this.shared.uGrain.value = g.grain.on ? g.grain.intensity : 0;
    this.shared.uBump.value = g.normals.on ? g.normals.intensity : 0;
    this.shared.uGloss.value = g.roughness.on ? g.roughness.intensity : 0;
    this.shared.uContact.value = g.contact.on ? g.contact.intensity : 0;
  }

  /** Painted by the world once it knows where everything stands. */
  readonly contactMap: { value: Texture | null } = { value: null };

  dispose(): void { for (const t of this.made.values()) t.dispose(); this.leaves?.map?.dispose(); this.contactMap.value?.dispose(); }

  /** One material for every leafy plant. */
  leafy(antialias: boolean): MeshStandardMaterial {
    return this.leaves ??= foliageMaterial(pixels.get('foliage' + this.size) ?? paintPixels('foliage', this.size), this.size * 2, antialias);
  }

  private texture(kind: SurfaceKind): Texture {
    let t = this.made.get(kind);
    if (t) return t;
    const data = pixels.get(kind + this.size) ?? paintPixels(kind, this.size);
    t = new DataTexture(data, this.size, this.size);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = this.anisotropy;
    t.needsUpdate = true;
    this.made.set(kind, t);
    return t;
  }

  private inject(m: MeshStandardMaterial, key: string, vertexHead: string, vertex: string, head: string, color: string, uniforms: Record<string, { value: unknown }>): MeshStandardMaterial {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.shared, uniforms);
      s.vertexShader = `varying vec3 vSurf;\nvarying float vRise;\nuniform bool uLocal;\n${vertexHead}\n${s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 surfWorld = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          surfWorld = instanceMatrix * surfWorld;
        #endif
        surfWorld = modelMatrix * surfWorld;
        vRise = surfWorld.y - max(0.0, -surfWorld.z - 8.0) * 0.12; // height above the ground, which climbs behind the path
        vSurf = uLocal ? position : surfWorld.xyz;
        ${vertex}`)}`;
      s.fragmentShader = `uniform mat3 normalMatrix;\nuniform bool uLocal;\n${HEAD}\n${head}\n${s.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>\n{\n${color}\n}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(mix(roughnessFactor, surfRough, uGloss), 0.08, 1.0);')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal = normalize(normal + (uLocal ? normalMatrix : mat3(viewMatrix)) * surfBump * uBump);`)}`;
    };
    // Without this, materials with different code would share one compiled program.
    m.customProgramCacheKey = () => key;
    return m;
  }

  material(color: number, look: Look): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
    const { moss = 0, cutEnds = false, worn = false, small = false, plain = false } = look;
    // One shader for every surface, switched by uniforms. A shader per combination drew no faster, and each took a computer about a second on its first visit.
    return this.inject(m, 'surface', 'attribute vec3 half3; varying vec3 vHalf;', 'vHalf = half3;',
      `uniform sampler2D tSurf, tMoss; uniform float uScale, uMoss; uniform vec3 cMoss, cCut; uniform bool uCut, uWorn, uSmall, uPlain;
      varying vec3 vHalf;`,
      `if (uPlain) surfRough = 0.95;
      else {
      vec3 n = abs(cross(dFdx(vSurf), dFdy(vSurf)));
      bool top = n.y > n.x && n.y > n.z;
      vec3 U = !top && n.x > n.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
      vec3 V = top ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      vec2 uvS = vec2(dot(vSurf, U), dot(vSurf, V));
      vec4 t = texture2D(tSurf, uvS * uScale);
      vec2 bump = t.rg * 2.0 - 1.0;
      float shade = tone(t.a) * tone(mix(0.5, texture2D(tSurf, uvS.yx * uScale * 0.17).a, 0.6));
      surfRough = t.b;
      if (uCut && top) {
        float r = length(vSurf.xz);
        diffuseColor.rgb = mix(diffuseColor.rgb, cCut, min(1.0, uGrain));
        shade = 1.0 + (sin(r * 70.0 + t.a * 5.0) * 0.16 - smoothstep(0.32, 0.4, r) * 0.45) * uGrain;
        bump *= 0.3;
      }
      diffuseColor.rgb *= shade;
      if (uWorn) {
        vec3 e = vHalf - abs(vSurf);
        float edge = top ? min(e.x, e.z) : n.x > n.z ? min(e.y, e.z) : min(e.x, e.y);
        float rub = (1.0 - smoothstep(0.0, 0.07, edge + (t.a - 0.5) * 0.09)) * min(1.0, uGrain);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.7 + 0.05, rub * 0.7);
      }
      if (uMoss > 0.0) {
        vec3 face = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        float up = (vec4(face, 0.0) * viewMatrix).y;
        vec4 g = texture2D(tMoss, uvS * 0.8);
        float k = smoothstep(0.7, 0.95, up * 0.55 + (g.a - t.a) * 0.7 + (texture2D(tMoss, uvS.yx * 0.13 + 0.37).a - 0.5) * 1.4 + uMoss * 0.45) * uMoss * min(1.0, uGrain);
        diffuseColor.rgb = mix(diffuseColor.rgb, cMoss * tone(g.a), k);
        bump = mix(bump, g.rg * 2.0 - 1.0, k);
        surfRough = mix(surfRough, 0.97, k);
      }
      if (!uSmall) diffuseColor.rgb *= mix(vec3(1.0), CONTACT_DARK, clamp(uContact * 0.6 * (1.0 - smoothstep(-0.05, 0.55, vRise)), 0.0, 1.0));
      surfBump = U * bump.x + V * bump.y;
      }`, {
        tSurf: { value: this.texture(look.kind) }, uScale: { value: look.scale }, uLocal: { value: look.space === 'local' },
        tMoss: { value: this.texture(look.mossKind ?? 'moss') }, uMoss: { value: moss }, cMoss: { value: new Color(look.mossColor ?? 0x55803a) },
        uCut: { value: cutEnds }, cCut: { value: new Color(0xc39a63) }, uWorn: { value: worn }, uSmall: { value: small }, uPlain: { value: plain },
      });
  }

  /** Ground of any world. `vertexColors` stay as the look with the effect off. */
  terrain(o: GroundSpec, halfWidth: number): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
    return this.inject(m, `surface:terrain:${o.path.scale}:${o.side.scale}`, '', '',
      'uniform sampler2D tPath, tSide, tContact; uniform vec3 cPath, cSide, cFar; uniform float uHalf, uWet; uniform vec4 uShape;',
      `vec2 w = vSurf.xz;
      vec4 p = texture2D(tPath, w * ${o.path.scale.toFixed(3)});
      vec4 s = texture2D(tSide, w * ${o.side.scale.toFixed(3)});
      float big = texture2D(tSide, w * 0.037).a;
      float mid = texture2D(tPath, w.yx * 0.061).a;
      float path = 1.0 - abs(w.y + sin(w.x * 0.12) * uShape.y) / uShape.x;
      float k = smoothstep(-0.03, 0.03 + uShape.z * 0.25, path + ((big - 0.5) * 0.9 + (p.a - s.a) * 0.45) * uShape.z);
      float outside = clamp((abs(w.y) - uHalf - 1.0) / 10.0, 0.0, 1.0);
      vec3 all = mix(mix(cSide, cFar, outside) * tone(s.a), cPath * tone(p.a), k) * tone(mix(0.5, mid, 0.6));
      float damp = smoothstep(0.55, 0.7, big + (0.5 - p.a) * 0.3) * uWet * min(1.0, uGloss);
      diffuseColor.rgb = mix(diffuseColor.rgb, all * (1.0 - damp * 0.4), min(1.0, uGrain));
      float open = texture2D(tContact, (w - vec2(${CONTACT_AREA.x.toFixed(1)}, ${CONTACT_AREA.z.toFixed(1)})) / vec2(${CONTACT_AREA.w.toFixed(1)}, ${CONTACT_AREA.d.toFixed(1)})).r;
      diffuseColor.rgb *= mix(vec3(1.0), CONTACT_DARK, clamp((1.0 - open) * uContact, 0.0, 1.0));
      vec2 bump = mix(s.rg, p.rg, k) * 2.0 - 1.0;
      surfRough = mix(mix(s.b, p.b, k), 0.12, damp);
      surfBump = vec3(bump.x, 0.0, bump.y) * (1.0 - damp * 0.9);`, {
        tPath: { value: this.texture(o.path.kind) }, tSide: { value: this.texture(o.side.kind) }, tContact: this.contactMap, uHalf: { value: halfWidth }, uWet: { value: o.wet ?? 0 },
        cPath: { value: new Color(o.path.color) }, cSide: { value: new Color(o.side.color) }, cFar: { value: new Color(o.far) }, uLocal: { value: false }, uShape: { value: new Vector4(o.width, o.wind, o.ragged ?? 1, 0) },
      });
  }

  /** Dirt path, damp in places, breaking up into moss and grass. `vertexColors` stay as the look with the effect off. */
  ground(halfWidth: number): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
    return this.inject(m, 'surface:ground', '', '',
      'uniform sampler2D tDirt, tGrass, tMoss; uniform vec3 cDirt, cGrass, cDeep, cMoss; uniform float uHalf; uniform sampler2D tContact;',
      `vec2 w = vSurf.xz;
      float big = texture2D(tDirt, w * 0.031).a;
      float mid = texture2D(tMoss, w.yx * 0.047).a;
      vec4 d = texture2D(tDirt, w * 0.27);
      vec4 g = texture2D(tGrass, w * 0.36);
      vec4 s = texture2D(tMoss, w * 0.31);
      float path = 1.0 - abs(w.y + sin(w.x * 0.12) * 1.6) / 4.4;
      float kDirt = smoothstep(0.02, 0.3, path + (big - 0.5) * 0.9 + (d.a - g.a) * 0.45);
      float kMoss = smoothstep(0.5, 0.72, mid + (s.a - g.a) * 0.3 + 0.12 * (1.0 - abs(path)));
      float outside = clamp((abs(w.y) - uHalf - 1.0) / 10.0, 0.0, 1.0);
      vec3 green = mix(mix(cGrass, cDeep, outside) * tone(g.a), cMoss * tone(s.a), kMoss);
      vec2 bump = mix(g.rg, s.rg, kMoss) * 2.0 - 1.0;
      float damp = smoothstep(0.5, 0.72, big + (0.5 - d.a) * 0.35) * kDirt * min(1.0, uGloss);
      vec3 soil = cDirt * tone(d.a) * mix(vec3(1.0), vec3(0.6, 0.52, 0.42), damp);
      vec3 all = mix(green, soil, kDirt) * tone(mix(0.5, mid, 0.7));
      diffuseColor.rgb = mix(diffuseColor.rgb, all, min(1.0, uGrain));
      float open = texture2D(tContact, (w - vec2(${CONTACT_AREA.x.toFixed(1)}, ${CONTACT_AREA.z.toFixed(1)})) / vec2(${CONTACT_AREA.w.toFixed(1)}, ${CONTACT_AREA.d.toFixed(1)})).r;
      diffuseColor.rgb *= mix(vec3(1.0), CONTACT_DARK, clamp((1.0 - open) * uContact, 0.0, 1.0));
      bump = mix(bump, (d.rg * 2.0 - 1.0) * (1.0 - damp * 0.6), kDirt);
      surfRough = mix(mix(g.b, s.b, kMoss), mix(d.b, 0.62, damp), kDirt);
      surfBump = vec3(bump.x, 0.0, bump.y);`, {
        tDirt: { value: this.texture('dirt') }, tGrass: { value: this.texture('grass') }, tMoss: { value: this.texture('moss') }, uHalf: { value: halfWidth }, uLocal: { value: false }, tContact: this.contactMap,
        cDirt: { value: new Color(0x86643e) }, cGrass: { value: new Color(0x4c8236) }, cDeep: { value: new Color(0x2c5a2c) }, cMoss: { value: new Color(0x5a7a34) },
      });
  }
}
