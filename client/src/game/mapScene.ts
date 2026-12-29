import {
  BoxGeometry, BufferGeometry, CanvasTexture, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial,
  Path, PlaneGeometry, Quaternion, RepeatWrapping, Scene, Shape, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector2, Vector3, type Material, type Object3D,
} from 'three';
import { BRIDGES, MAP, NEXT_ISLAND, WORLDS, mapHeight, type Island, type LevelId, type Medal, type Scenery } from '@sgmo/shared';
import { makeFoe } from './monster';
import type { Actor } from './models';
import { makeTrex } from './trex';

/** Height of the cloth sea. */
const SEA = -2.6;
const MEDALS: Record<Medal, string> = { gold: '#ffcf3f', silver: '#d5dde2', bronze: '#e0975a' };
/** Felt and button colours of each world. */
const LOOKS: Record<LevelId, { felt: number; button: number }> = { bootcamp: { felt: 0xb59a5b, button: 0xe2553d }, jungle: { felt: 0x5f9a45, button: 0xf2b01e } };

/** What the page knows and the scene shows. */
export interface MapTexts { names: Record<LevelId, string>; next: string; medals: Partial<Record<LevelId, Medal>> }
export interface MapScene { update(time: number, near: ReadonlySet<LevelId>): void; dispose(): void }

function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function tiled(t: CanvasTexture, x: number, y: number): CanvasTexture { t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(x, y); return t; }

/** Short crossed fibres, nearly white: the material gives the colour. */
function feltTexture(rand: () => number): CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const [x, y, a] = [rand() * 256, rand() * 256, rand() * 6.3];
      g.strokeStyle = rand() < 0.5 ? 'rgb(255 255 255 / 30%)' : 'rgb(120 120 120 / 22%)';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 7); g.stroke();
    }
  });
}
/** The edge of a cut cardboard sheet. */
function cardboardTexture(): CanvasTexture {
  return canvasTexture(64, 64, (g) => {
    g.fillStyle = '#d9b382'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#a47c4c'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 8, 3, 48);
    g.fillStyle = '#f0d3a6'; g.fillRect(0, 0, 64, 6); g.fillRect(0, 58, 64, 6);
  });
}
/** Rows of scalloped waves sewn on blue cloth. */
function seaTexture(): CanvasTexture {
  return canvasTexture(256, 256, (g) => {
    g.fillStyle = '#2f7f97'; g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 4; row++) for (let i = -1; i < 5; i++) {
      const x = i * 64 + (row % 2) * 32 + 32;
      const y = row * 64 + 40;
      g.fillStyle = row % 2 ? '#37899f' : '#2a7690';
      g.beginPath(); g.arc(x, y, 32, Math.PI, 0); g.fill();
      g.strokeStyle = 'rgb(235 250 250 / 45%)'; g.lineWidth = 2.5; g.setLineDash([7, 6]);
      g.beginPath(); g.arc(x, y, 27, Math.PI, 0); g.stroke();
    }
  });
}

/** A paper tag with the name of a world and, once its flag was taken, the medal. */
function makeLabel(text: string, medal: Medal | undefined, muted = false): Sprite {
  const map = canvasTexture(512, 160, (g) => {
    g.fillStyle = 'rgb(0 0 0 / 28%)'; g.beginPath(); g.roundRect(12, 18, 492, 132, 26); g.fill();
    g.fillStyle = muted ? '#cfd6d2' : '#fbf1d9'; g.beginPath(); g.roundRect(8, 8, 492, 132, 26); g.fill();
    g.strokeStyle = muted ? '#7d8a84' : '#c25b35'; g.lineWidth = 5; g.setLineDash([16, 11]); g.beginPath(); g.roundRect(20, 20, 468, 108, 18); g.stroke();
    g.fillStyle = '#3b2a1c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const room = medal ? 340 : 430;
    let size = 62;
    do g.font = `800 ${size}px system-ui, sans-serif`; while (g.measureText(text).width > room && (size -= 2) > 20);
    g.fillText(text, medal ? 214 : 254, 77);
    if (!medal) return;
    g.setLineDash([]);
    g.fillStyle = '#c0392b'; g.fillRect(412, 26, 16, 40); g.fillRect(434, 26, 16, 40);
    g.fillStyle = MEDALS[medal]; g.beginPath(); g.arc(431, 86, 31, 0, 7); g.fill();
    g.strokeStyle = 'rgb(0 0 0 / 35%)'; g.lineWidth = 4; g.stroke();
  });
  const s = new Sprite(new SpriteMaterial({ map, depthWrite: false }));
  s.scale.set(5.1, 1.6, 1);
  return s;
}

/** Builds the diorama: felt islands on cardboard, sewn paths, wooden bridges and a button for each world. */
export function buildMapScene(scene: Scene, texts: MapTexts, shadows: boolean): MapScene {
  const rand = rng(5150);
  const root = new Group();
  scene.add(root);
  const felt = tiled(feltTexture(rand), 0.22, 0.22);
  const board = tiled(cardboardTexture(), 0.5, 1);
  const sea = tiled(seaTexture(), 44, 44);
  const cloth = (color: number, extra: object = {}) => new MeshStandardMaterial({ color, map: felt, roughness: 1, ...extra });
  const plain = (color: number, extra: object = {}) => new MeshStandardMaterial({ color, roughness: 0.9, ...extra });
  const cream = plain(0xfff3d6);
  const wood = plain(0xb98549);
  const card = new MeshStandardMaterial({ map: board, roughness: 1 });
  const actors: Actor[] = [];

  const put = (parent: Object3D, geo: BufferGeometry, m: Material | Material[], x = 0, y = 0, z = 0): Mesh => {
    const o = new Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = shadows; o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const many = (geo: BufferGeometry, m: Material, at: Matrix4[]): void => {
    const mesh = new InstancedMesh(geo, m, at.length);
    at.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.frustumCulled = false;
    root.add(mesh);
  };
  const place = (x: number, y: number, z: number, yaw = 0, s = new Vector3(1, 1, 1)) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw), s);

  const water = put(root, new PlaneGeometry(420, 420).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: sea, roughness: 0.95 }), 28, SEA, 0);
  water.castShadow = false;

  // ---------------------------------------------------------------- islands

  const stitches: Matrix4[] = [];
  /** Outline cut by hand: never inside the ground players can walk on. */
  const outline = (r: number, wobble: number): Shape => {
    const [a, b, c] = [rand() * 6, rand() * 6, rand() * 6];
    const at = (k: number) => r + (wobble * (3 + Math.sin(k * 3 + a) + Math.sin(k * 5 + b) + Math.sin(k * 8 + c) * 0.6)) / 4;
    const points = Array.from({ length: 72 }, (_, i) => { const k = (i / 72) * Math.PI * 2; return new Vector2(Math.cos(k) * at(k), Math.sin(k) * at(k)); });
    return new Shape(points);
  };
  const slab = (i: Island, shape: Shape, top: number, depth: number, m: Material | Material[], bevel: number) => {
    const geo = new ExtrudeGeometry(shape, { depth: depth - bevel, bevelEnabled: bevel > 0, bevelSize: bevel * 0.6, bevelThickness: bevel, bevelSegments: 3, curveSegments: 4 });
    geo.rotateX(Math.PI / 2); // drawn on the floor, going down
    put(root, geo, m, i.x, top - bevel, i.z);
  };
  const island = (i: Island, color: number) => {
    slab(i, outline(i.r + 0.15, 0.5), i.y, 0.4, cloth(color), 0.14);
    let top = i.y - 0.4;
    for (let k = 0; top > SEA; k++) { slab(i, outline(i.r + 0.5 + k * 0.35, 0.6), top, 0.55, [cloth(0xcaa170), card], 0); top -= 0.55; }
    const n = Math.round(i.r * 5);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      stitches.push(place(i.x + Math.cos(a) * (i.r - 0.12), i.y + 0.02, i.z + Math.sin(a) * (i.r - 0.12), -a));
    }
  };
  for (const w of WORLDS) island(w.island, LOOKS[w.level].felt);
  island(BRIDGES[0]![1], 0xd8c27a);
  island(NEXT_ISLAND, 0x8d8fb5);

  /** A sewn line on the ground from one point to another. */
  const seam = (ax: number, az: number, bx: number, bz: number) => {
    const d = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(bx - ax, bz - az);
    for (let s = 0.3; s < d; s += 0.75) { const x = ax + ((bx - ax) * s) / d; const z = az + ((bz - az) * s) / d; stitches.push(place(x, mapHeight(x, z) + 0.02, z, yaw, new Vector3(1.5, 1, 1.25))); }
  };

  // ---------------------------------------------------------------- bridges

  const planks: Matrix4[] = [];
  const posts: Matrix4[] = [];
  const ropes: Matrix4[] = [];
  for (const [a, b] of BRIDGES) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const [ux, uz] = [(b.x - a.x) / d, (b.z - a.z) / d];
    const yaw = Math.atan2(ux, uz);
    const spot = (s: number, side = 0): Vector3 => { const [x, z] = [a.x + ux * s, a.z + uz * s]; return new Vector3(x - uz * side, mapHeight(x, z), z + ux * side); };
    const [from, to] = [a.r - 0.3, d - b.r + 0.3];
    for (let s = from; s <= to; s += 0.42) { const p = spot(s); planks.push(place(p.x, p.y - 0.02, p.z, yaw + (rand() - 0.5) * 0.07)); }
    const spans = Math.max(1, Math.round((to - from) / 1.9));
    for (const side of [-1, 1]) for (let k = 0; k <= spans; k++) {
      const p = spot(from + ((to - from) * k) / spans, side * (MAP.bridge + 0.32));
      posts.push(place(p.x, p.y + 0.4, p.z));
      if (k === 0) continue;
      const q = spot(from + ((to - from) * (k - 1)) / spans, side * (MAP.bridge + 0.32));
      // Two straight pieces that meet lower down: a slack rope.
      const mid = p.clone().add(q).multiplyScalar(0.5); mid.y += 0.55; p.y += 0.82; q.y += 0.82;
      for (const [m, n] of [[q, mid], [mid, p]] as const) {
        const line = n.clone().sub(m);
        ropes.push(new Matrix4().compose(m.clone().add(n).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), line.clone().normalize()), new Vector3(1, line.length(), 1)));
      }
    }
  }
  many(new BoxGeometry(MAP.bridge * 2 + 0.7, 0.1, 0.36), wood, planks);
  many(new CylinderGeometry(0.08, 0.1, 1, 8), plain(0x7c5530), posts);
  many(new CylinderGeometry(0.035, 0.035, 1, 6), plain(0xe8d5a8), ropes);

  // ---------------------------------------------------------------- scenery

  const leaves = [0x3f7d3a, 0x568f3c, 0x2f6b46].map((c) => cloth(c));
  const makers: Record<Scenery['look'], (g: Group) => void> = {
    tree(g) {
      const h = 0.9 + rand() * 0.4;
      put(g, new CylinderGeometry(0.13, 0.17, 1, 8), wood, 0, 0.5);
      if (rand() < 0.5) for (let k = 0; k < 3; k++) put(g, new ConeGeometry(0.95 - k * 0.22, 1.05, 14), leaves[(k + 1) % 3]!, 0, (1.2 + k * 0.62) * h);
      else { put(g, new SphereGeometry(0.85, 18, 14), leaves[0]!, 0, 1.7 * h); put(g, new SphereGeometry(0.55, 16, 12), leaves[1]!, 0.45, 2.25 * h, 0.2); }
    },
    tent(g) {
      const side = new Shape([new Vector2(-1.3, 0), new Vector2(1.3, 0), new Vector2(0, 1.75)]);
      const door = new Path([new Vector2(-0.42, 0), new Vector2(0, 1.1), new Vector2(0.42, 0)]);
      side.holes.push(door);
      const canvas = new ExtrudeGeometry(side, { depth: 2.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
      put(g, canvas.translate(0, 0.02, -1.05), cloth(0x6d7a45));
      put(g, new BoxGeometry(1, 1.1, 1.9), plain(0x22291c), 0, 0.5, -0.12);
      put(g, new CylinderGeometry(0.03, 0.03, 0.9, 6), cream, 0, 2.1, 0);
      put(g, new BoxGeometry(0.5, 0.3, 0.03), cloth(0xe2553d), 0.27, 2.38, 0);
      g.rotation.y = 0.35;
    },
    target(g) {
      put(g, new CylinderGeometry(0.06, 0.08, 1.3, 8), wood, 0, 0.65);
      [0xe2553d, 0xfff3d6, 0xe2553d].forEach((c, k) => { put(g, new CylinderGeometry(0.62 - k * 0.2, 0.62 - k * 0.2, 0.06, 28).rotateX(Math.PI / 2), cloth(c), 0, 1.45, k * 0.04); });
      g.rotation.y = -0.4;
    },
    colossus(g) {
      const toy = makeFoe('boss');
      toy.root.scale.setScalar(0.62);
      toy.root.rotation.y = -Math.PI / 2; // towards the camera
      put(g, new CylinderGeometry(1.6, 1.7, 0.18, 28), cloth(0x8f4632), 0, 0.09);
      toy.root.position.y = 0.18;
      g.add(toy.root); actors.push(toy);
    },
    trex(g) {
      const toy = makeTrex();
      toy.root.scale.setScalar(0.72);
      toy.root.rotation.y = Math.PI * 1.15;
      g.add(toy.root); actors.push(toy);
    },
  };
  for (const { island: land, portal, scenery } of WORLDS) {
    for (const s of scenery) { const g = new Group(); g.position.set(s.x, land.y, s.z); makers[s.look](g); root.add(g); }
    const bridge = BRIDGES.flatMap(([a, b]) => (a === land ? [b] : b === land ? [a] : []));
    for (const to of bridge) {
      const d = Math.hypot(to.x - land.x, to.z - land.z);
      const [sx, sz] = [land.x + ((to.x - land.x) * land.r) / d, land.z + ((to.z - land.z) * land.r) / d];
      const gap = Math.hypot(sx - portal.x, sz - portal.z);
      seam(portal.x + ((sx - portal.x) * 2.1) / gap, portal.z + ((sz - portal.z) * 2.1) / gap, sx, sz);
    }
  }
  many(new CapsuleGeometry(0.05, 0.26, 3, 6).rotateX(Math.PI / 2), cream, stitches);

  // ---------------------------------------------------------------- portals and labels

  const rim = new LatheGeometry([[1.7, 0], [1.68, 0.08], [1.55, 0.2], [1.3, 0.2], [1.15, 0.12], [0, 0.12]].map(([x, y]) => new Vector2(x, y)), 48);
  const portals = WORLDS.map(({ level, island: land, portal }) => {
    const g = new Group();
    g.position.set(portal.x, land.y, portal.z);
    const button = plain(LOOKS[level].button, { roughness: 0.4, emissive: LOOKS[level].button, emissiveIntensity: 0.1 });
    put(g, rim, button);
    for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]] as const) put(g, new CircleGeometry(0.17, 20).rotateX(-Math.PI / 2), plain(0x2b1d14), x, 0.125, z).castShadow = false;
    const ring = put(g, new TorusGeometry(1.95, 0.05, 8, 48).rotateX(Math.PI / 2), plain(0xfff3d6, { emissive: 0xffe9a8, emissiveIntensity: 0.8 }), 0, 0.3);
    ring.castShadow = false;
    const label = makeLabel(texts.names[level], texts.medals[level]);
    label.position.y = 4.1;
    g.add(label);
    root.add(g);
    return { level, button, ring, label };
  });
  const next = makeLabel(texts.next, undefined, true);
  next.position.set(NEXT_ISLAND.x - NEXT_ISLAND.r, NEXT_ISLAND.y + 4.6, NEXT_ISLAND.z); // over the near shore, or it would be out of the frame
  root.add(next);

  // ---------------------------------------------------------------- cotton clouds

  const cotton = plain(0xffffff, { emissive: 0xb9cbd6, emissiveIntensity: 0.25 });
  const puff = new SphereGeometry(1, 14, 10);
  const cloud = (x: number, y: number, z: number, size: number): Group => {
    const g = new Group();
    for (let k = 0; k < 5; k++) { const s = size * (0.55 + rand() * 0.5); put(g, puff, cotton, (k - 2) * size * 0.72, rand() * size * 0.35, (rand() - 0.5) * size * 0.7).scale.set(s, s * 0.8, s); }
    g.position.set(x, y, z);
    root.add(g);
    return g;
  };
  // Far from where people walk; the last ones hide the island under construction.
  const clouds = [cloud(-13, 3.5, -13, 1.5), cloud(14, 4.5, -15, 1.9), cloud(18, 0.2, 14, 1.2), cloud(44, 5, -17, 1.8),
    ...Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2; const r = NEXT_ISLAND.r * 0.72; return cloud(NEXT_ISLAND.x + Math.cos(a) * r, NEXT_ISLAND.y + 0.6 + rand() * 1.2, NEXT_ISLAND.z + Math.sin(a) * r, 1.9); }), cloud(NEXT_ISLAND.x, NEXT_ISLAND.y + 2.4, NEXT_ISLAND.z, 2.4)]
    .map((g) => ({ g, x: g.position.x, y: g.position.y, phase: rand() * 6 }));

  const [calm, lit] = [new Color(1, 1, 1), new Color(1.25, 1.2, 1.05)];
  return {
    update(time, near) {
      for (const p of portals) {
        const on = near.has(p.level);
        p.ring.position.y = 0.3 + (on ? 0.45 + Math.sin(time * 5) * 0.3 : Math.sin(time * 1.6) * 0.08);
        p.button.emissiveIntensity = on ? 0.55 : 0.1 + Math.max(0, Math.sin(time * 2.2)) * 0.12;
        p.label.position.y = (on ? 4.4 : 4.1) + Math.sin(time * 1.6) * 0.1;
        p.label.material.color.copy(on ? lit : calm);
      }
      for (const c of clouds) c.g.position.set(c.x + Math.sin(time * 0.16 + c.phase) * 0.8, c.y + Math.sin(time * 0.45 + c.phase) * 0.18, c.g.position.z);
      for (const a of actors) a.animate({ moving: false, crouch: false, prone: false, airborne: false, down: false, windup: false, attack: false, time });
    },
    dispose() {
      for (const a of actors) { a.root.removeFromParent(); a.dispose(); }
      const textures = new Set([felt, board, sea]);
      root.traverse((o) => {
        if (o instanceof Sprite) { o.material.map?.dispose(); o.material.dispose(); }
        if (!(o instanceof Mesh)) return;
        o.geometry.dispose();
        for (const m of [o.material].flat() as Material[]) m.dispose();
      });
      textures.forEach((t) => t.dispose());
      root.removeFromParent();
    },
  };
}
