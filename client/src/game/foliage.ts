import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, Vector3 } from 'three';
import { CELL } from './foliageAtlas';

/** Leaf cards: flat rectangles with the leaf shape cut out. */
class Cards {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uvs: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];

  /** Corners in order: bottom left, bottom right, top right, top left. `light` darkens the lower and the upper pair. */
  quad(corners: Vector3[], normals: Vector3[], [u0, v0, u1, v1]: readonly number[], light: [number, number]): void {
    const at = this.pos.length / 3;
    corners.forEach((p, i) => { this.pos.push(p.x, p.y, p.z); const n = normals[i % normals.length]!; this.nor.push(n.x, n.y, n.z); const l = light[i < 2 ? 0 : 1]; this.col.push(l, l, l); });
    this.uvs.push(u0!, v0!, u1!, v0!, u1!, v1!, u0!, v1!);
    this.idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const f = (a: number[], n: number) => new BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('uv', f(this.uvs, 2)); g.setAttribute('color', f(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}
const cell = ([x, y]: readonly [number, number], from = 0, to = 1) => [x / 2, (y + from) / 2, (x + 1) / 2, (y + to) / 2];
const UP = new Vector3(0, 1, 0);

/** A ball of branches with radius 1 (`dome`: only the upper half, for bushes). Lit as a ball, so the cards blend together. */
export function leafBall(cards: number, size: number, dome: boolean, rand: () => number): BufferGeometry {
  const out = new Cards();
  // Evenly spread, then shuffled: drawing only the first ones still leaves a whole ball.
  const order = Array.from({ length: cards }, (_, i) => i).sort(() => rand() - 0.5);
  for (const i of order) {
    const y = dome ? 0.05 + (i + 0.5) / cards * 0.9 : 1 - ((i + 0.5) / cards) * 1.9;
    const a = i * 2.39996; const r = Math.sqrt(Math.max(0, 1 - y * y));
    const dir = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    const face = dir.clone().add(new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(1.1)).normalize();
    const side = new Vector3().crossVectors(face, new Vector3(rand() - 0.5, rand() + 0.2, rand() - 0.5)).normalize();
    const top = new Vector3().crossVectors(side, face);
    const h = size * (0.8 + rand() * 0.45) / 2;
    const at = dir.clone().multiplyScalar(0.72);
    const corner = (sx: number, sy: number) => at.clone().addScaledVector(side, sx * h).addScaledVector(top, sy * h);
    const corners = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const light = 0.62 + 0.38 * (dir.y * 0.5 + 0.5);
    out.quad(corners, corners.map((p) => p.clone().normalize().addScaledVector(UP, 0.35).normalize()), cell(CELL.branch), [light, light]);
  }
  return out.build();
}

/** Fronds that rise from one point and bend down under their weight. Reaches about 1 to each side. */
export function fern(fronds: number, rand: () => number): BufferGeometry {
  const out = new Cards();
  const parts = 3;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rand() * 0.5; const dir = new Vector3(Math.cos(a), 0, Math.sin(a)); const side = new Vector3(-dir.z, 0, dir.x);
    const length = 0.8 + rand() * 0.35; const rise = 0.75 + rand() * 0.5;
    const spine = (u: number) => dir.clone().multiplyScalar(u * length).setY(rise * u * (1.45 - u) + 0.02);
    for (let k = 0; k < parts; k++) {
      const [u0, u1] = [k / parts, (k + 1) / parts];
      const [p, q] = [spine(u0), spine(u1)];
      const w = 0.3;
      const normal = new Vector3().crossVectors(q.clone().sub(p), side).normalize(); if (normal.y < 0) normal.negate();
      out.quad([p.clone().addScaledVector(side, -w), p.clone().addScaledVector(side, w), q.clone().addScaledVector(side, w), q.clone().addScaledVector(side, -w)], [normal.addScaledVector(UP, 0.4).normalize()], cell(CELL.fern, u0, u1), [0.5 + u0 * 0.5, 0.5 + u1 * 0.5]);
    }
  }
  return out.build();
}

/** Crossed cards, height 1. Lit like the ground it stands on, so it melts into the grass. */
export function grassTuft(rand: () => number): BufferGeometry {
  const out = new Cards();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI + rand() * 0.4; const x = Math.cos(a) * 0.6; const z = Math.sin(a) * 0.6;
    out.quad([new Vector3(-x, 0, -z), new Vector3(x, 0, z), new Vector3(x, 1, z), new Vector3(-x, 1, -z)], [UP], cell(CELL.tuft), [0.55, 1.05]);
  }
  return out.build();
}

/** A few fallen leaves on the ground, within 1 unit. */
export function fallenLeaves(count: number, rand: () => number): BufferGeometry {
  const out = new Cards();
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2; const r = Math.sqrt(rand()); const turn = rand() * Math.PI * 2; const s = 0.09 + rand() * 0.07;
    const at = new Vector3(Math.cos(a) * r, 0.025, Math.sin(a) * r);
    const x = new Vector3(Math.cos(turn), (rand() - 0.5) * 0.25, Math.sin(turn)); const z = new Vector3(-x.z, (rand() - 0.5) * 0.25, x.x);
    const corner = (i: number, j: number) => { const p = at.clone().addScaledVector(x, i * s).addScaledVector(z, j * s); p.y = Math.max(0.012, p.y); return p; };
    const k = i % 4; const u = 0.5 + (k % 2) * 0.25; const v = 0.5 + (k >> 1) * 0.25; const shade = 0.7 + rand() * 0.6;
    out.quad([corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)], [UP], [u, v, u + 0.25, v + 0.25], [shade, shade]);
  }
  // Leaves are painted lying on their side: the long axis is u.
  return out.build();
}

export function foliageMaterial(pixels: Uint8Array<ArrayBuffer>, size: number, antialias: boolean): MeshStandardMaterial {
  const map = new DataTexture(pixels, size, size);
  map.magFilter = LinearFilter;
  map.minFilter = LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  map.needsUpdate = true;
  const m = new MeshStandardMaterial({ map, vertexColors: true, roughness: 1, envMapIntensity: 0.6, side: DoubleSide, alphaTest: 0.45, alphaToCoverage: antialias });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      // Small mipmaps average leaf and gap; without this, distant plants would thin out and vanish.
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 leafPx = vMapUv * ${size.toFixed(1)};
        float leafMip = max(0.0, 0.5 * log2(max(dot(dFdx(leafPx), dFdx(leafPx)), dot(dFdy(leafPx), dFdy(leafPx)))));
        diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + leafMip * 0.2));`)
      // Both faces of a card use the plant's own rounded normal.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  m.customProgramCacheKey = () => `foliage:${size}`;
  return m;
}
