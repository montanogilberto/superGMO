import {
  BoxGeometry, BufferAttribute, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide, Euler, Group,
  IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Scene, SphereGeometry, SRGBColorSpace, Vector3, type BufferGeometry, type Material,
} from 'three';
import { FLAG, type Level } from '@sgmo/shared';
import { ContactMap } from './contact';
import { fallenLeaves, fern, grassTuft, leafBall } from './foliage';
import type { Graphics } from './graphics';
import { wornBox, type Surfaces } from './surfaces';

/** Repeatable pseudo-random numbers: both players see the same jungle. */
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

interface Item { p: Vector3; s: Vector3; ry?: number; q?: Quaternion; tint?: number | Color }

/** Trunk from y = 0 to 1 that widens into roots at the foot. */
function trunkGeometry(): CylinderGeometry {
  const g = new CylinderGeometry(0.2, 0.3, 1, 10, 7);
  g.translate(0, 0.5, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i); const x = p.getX(i); const z = p.getZ(i);
    const root = Math.max(0, 1 - y / 0.3) ** 2;
    const k = 1 + root * (0.45 + 0.55 * Math.cos(Math.atan2(z, x) * 5));
    p.setXYZ(i, x * k, y, z * k);
  }
  return g;
}

export interface World { gate: Group; apply(g: Graphics): void; setGate(x: number | null): void;
  /** `taken`: someone has the flag, so it comes down the pole. */
  update(time: number, dt?: number, taken?: boolean): void }

/** Where the cloth hangs before anyone takes it, and where it ends. */
const CLOTH = { top: FLAG.pole - 0.85, low: 1.5, w: 2.2, h: 1.3 };
function clothTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 152;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2b01e'; g.fillRect(0, 0, 256, 152);
  g.fillStyle = '#1f4d2c'; g.fillRect(0, 0, 256, 16); g.fillRect(0, 136, 256, 16);
  g.font = '900 78px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('GMO', 128, 80);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** `bothSides`: also plant the near side, which the classic camera looks over and must keep clear. */
export function buildWorld(scene: Scene, level: Level, { shadowMap, sparse, antialias }: Graphics, surfaces: Surfaces, bothSides = false): World {
  const rand = rng(20261);
  const hw = level.halfWidth;
  // Ground: dirt path in the middle, grass at the sides, small bumps outside the playable strip.
  /** Flat where people walk, small bumps outside. */
  const groundY = (x: number, z: number) => {
    const out = Math.max(0, Math.abs(z) - hw - 1);
    return out > 0 ? Math.sin(x * 0.35 + z) * 0.35 * Math.min(1, out / 4) + (z < 0 ? out * 0.12 : -out * 0.06) : 0;
  };
  const contact = new ContactMap(sparse ? 4 : 7);
  const ground = new PlaneGeometry(level.length + 90, 90, 150, 60);
  ground.rotateX(-Math.PI / 2);
  ground.translate(level.length / 2, 0, -8);
  {
    const pos = ground.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const dirt = new Color(0x8f7148);
    const grass = new Color(0x4c8a3a);
    const deep = new Color(0x2c5f2e);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const out = Math.max(0, Math.abs(z) - hw - 1);
      pos.setY(i, groundY(x, z));
      const path = Math.max(0, 1 - Math.abs(z + Math.sin(x * 0.12) * 1.6) / 4.4);
      const c = grass.clone().lerp(deep, Math.min(1, out / 10)).lerp(dirt, Math.min(1, path * 1.7));
      c.offsetHSL(0, 0, (rand() - 0.5) * 0.045);
      c.toArray(colors, i * 3);
    }
    ground.setAttribute('color', new BufferAttribute(colors, 3));
    ground.computeVertexNormals();
  }
  const floor = new Mesh(ground, surfaces.ground(hw));
  floor.receiveShadow = true;
  scene.add(floor);

  const std = (color: number, extra: object = {}) => new MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...extra });
  const scatter = (geo: BufferGeometry, material: Material, items: Item[], shadow = true): InstancedMesh => {
    const mesh = new InstancedMesh(geo, material, items.length);
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, m.compose(it.p, it.q ?? q.setFromAxisAngle(up, it.ry ?? 0), it.s));
      // Always a colour, even plain white: meshes without one would need a shader of their own.
      mesh.setColorAt(i, it.tint instanceof Color ? it.tint : new Color(1, 1, 1).multiplyScalar(it.tint ?? 1));
    });
    mesh.castShadow = shadow && shadowMap > 0;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };

  // Trees behind the path; only low plants in front, so nothing hides the fight.
  const leafy = surfaces.leafy(antialias);
  /** What `apply` can thin out: leaves by drawing fewer cards of each plant, props by drawing fewer of them. */
  const plants: InstancedMesh[] = [];
  const props: { mesh: InstancedMesh; max: number }[] = [];
  const n = sparse ? 110 : 230;
  const trunks: Item[] = [];
  const cores: Item[] = [];
  const crowns: Item[] = [];
  const plantTree = (rand: () => number, side: 1 | -1, depth: number) => {
    const x = -20 + rand() * (level.length + 50);
    const z = side * (hw + 2.5 + rand() ** 1.6 * depth);
    const h = 5 + rand() * 6;
    const y = groundY(x, z);
    const thick = 0.7 + rand() ** 2 * 0.9;
    const lean = new Quaternion().setFromEuler(new Euler((rand() - 0.5) * 0.16, rand() * 6, (rand() - 0.5) * 0.16));
    trunks.push({ p: new Vector3(x, y - 0.3, z), s: new Vector3(thick, h, thick), q: lean });
    const top = new Vector3(0, h - 0.3, 0).applyQuaternion(lean).add(new Vector3(x, y, z));
    const s = (1.9 + rand() * 1.5) * (0.8 + thick * 0.2);
    const tint = new Color().setHSL(0.24 + rand() * 0.07, 0.5 + rand() * 0.14, 0.3 + rand() * 0.09);
    cores.push({ p: top, s: new Vector3(s * 0.7, s * 0.5, s * 0.7), ry: rand() * 6 });
    crowns.push({ p: top, s: new Vector3(s, s * 0.75, s), ry: rand() * 6, tint });
    crowns.push({ p: top.clone().add(new Vector3(rand() * 2.4 - 1.2, s * 0.5, rand() * 1.6 - 0.8)), s: new Vector3(s * 0.7, s * 0.6, s * 0.7), ry: rand() * 6, tint: tint.clone().multiplyScalar(1.15) });
  };
  for (let i = 0; i < n; i++) plantTree(rand, -1, 30);
  // With its own random numbers, so the rest of the jungle is the same in both modes.
  const near = rng(4711);
  if (bothSides) for (let i = 0; i < n * 0.8; i++) plantTree(near, 1, 24);
  scatter(trunkGeometry(), surfaces.material(0x6b4a2f, { kind: 'bark', scale: 0.5, space: 'world' }), trunks);
  scatter(new IcosahedronGeometry(1, 0), surfaces.material(0x1c3a1c, { kind: 'moss', scale: 1, space: 'world', plain: true }), cores, false); // dark heart, so the sky does not show through
  const treetops = scatter(leafBall(34, 1.05, false, rand), leafy, crowns);
  plants.push(treetops);
  // The shadow map gets a third of the leaves: the light on the ground looks the same and costs far less.
  let shown = 0;
  treetops.onBeforeShadow = () => { shown = treetops.geometry.drawRange.count; treetops.geometry.setDrawRange(0, Math.min(shown, 12 * 6)); };
  treetops.onAfterShadow = () => treetops.geometry.setDrawRange(0, shown);

  const ferns: Item[] = [];
  const bushes: Item[] = [];
  for (let i = 0; i < (sparse ? 170 : 420); i++) {
    const front = rand() < 0.35;
    const x = -14 + rand() * (level.length + 30);
    const z = front ? hw + 1.4 + rand() * 7 : -hw - 0.9 - rand() * 4;
    const s = front ? 0.4 + rand() * 0.35 : 0.6 + rand() * 0.75;
    const tint = new Color().setHSL(0.23 + rand() * 0.08, 0.6 + rand() * 0.15, 0.22 + rand() * 0.09);
    const bush = !front && rand() < 0.4;
    (bush ? bushes : ferns).push({ p: new Vector3(x, groundY(x, z) - 0.05, z), s: bush ? new Vector3(s, s * 0.9, s) : new Vector3(s * 1.15, s, s * 1.15), ry: rand() * 6, tint });
    contact.add(x, z, s * 0.4, s * 0.4, true, s * 0.8, 0.6);
  }
  if (bothSides) for (let i = 0; i < (sparse ? 60 : 150); i++) {
    const x = -14 + near() * (level.length + 30);
    const z = hw + 0.9 + near() * 5;
    const s = 0.6 + near() * 0.75;
    const tint = new Color().setHSL(0.23 + near() * 0.08, 0.6 + near() * 0.15, 0.22 + near() * 0.09);
    const bush = near() < 0.5;
    (bush ? bushes : ferns).push({ p: new Vector3(x, groundY(x, z) - 0.05, z), s: bush ? new Vector3(s, s * 0.9, s) : new Vector3(s * 1.15, s, s * 1.15), ry: near() * 6, tint });
    contact.add(x, z, s * 0.4, s * 0.4, true, s * 0.8, 0.6);
  }
  plants.push(scatter(fern(9, rand), leafy, ferns, false), scatter(leafBall(20, 0.95, true, rand), leafy, bushes, false));

  // Ground props. They stay low and out of the middle of the path, so they never look like cover or hide a pickup.
  const inBox = (x: number, z: number) => level.boxes.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.15 && Math.abs(z - b.z) < b.d / 2 + 0.15);
  /** `from`, `to`: distance from the centre line of the path, which winds; it is about 3.7 wide to each side. */
  const strew = (count: number, from: number, to: number, make: (x: number, z: number, far: number) => Item) => {
    const items: Item[] = [];
    while (items.length < count) {
      const far = rand() ** 1.5;
      const x = -14 + rand() * (level.length + 28);
      const z = (rand() < 0.5 ? -1 : 1) * (from + far * (to - from)) - Math.sin(x * 0.12) * 1.6;
      if (!inBox(x, z)) items.push(make(x, z, far));
    }
    return items;
  };
  const strewn = (geo: BufferGeometry, m: Material, items: Item[], shadow = false) => { props.push({ mesh: scatter(geo, m, items, shadow), max: items.length }); };
  strewn(grassTuft(rand), leafy, strew(3000, 3.5, 12, (x, z, far) => {
    const s = 0.16 + rand() * 0.16 + Math.min(0.14, far * 0.4);
    return { p: new Vector3(x, groundY(x, z) - 0.02, z), s: new Vector3(s * 1.3, s, s * 1.3), ry: rand() * 6, tint: new Color().setHSL(0.22 + rand() * 0.06, 0.6, 0.23 + rand() * 0.09) };
  }));
  strewn(fallenLeaves(6, rand), leafy, strew(420, 2.6, 9, (x, z) => ({ p: new Vector3(x, groundY(x, z), z), s: new Vector3(1, 1, 1), ry: rand() * 6, tint: new Color().setHSL(0.05 + rand() * 0.09, 0.65, 0.18 + rand() * 0.12) })));
  strewn(new IcosahedronGeometry(1, 0), surfaces.material(0x9a8f7e, { kind: 'stone', scale: 1.5, space: 'world', small: true }), strew(700, 2.4, 7.5, (x, z) => {
    const s = 0.035 + rand() ** 3 * 0.12;
    return { p: new Vector3(x, groundY(x, z) + s * 0.2, z), s: new Vector3(s * 1.3, s * 0.7, s), ry: rand() * 6, tint: 0.6 + rand() * 0.6 };
  }));
  const twig = new CylinderGeometry(0.012, 0.022, 1, 4);
  twig.rotateZ(Math.PI / 2);
  strewn(twig, surfaces.material(0x7a5d40, { kind: 'bark', scale: 1.5, space: 'world', small: true }), strew(260, 2.8, 8, (x, z) => ({ p: new Vector3(x, groundY(x, z) + 0.03, z), s: new Vector3(0.3 + rand() * 0.6, 1, 1), ry: rand() * 6 })));

  const rocks: Item[] = [];
  for (let i = 0; i < 60; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const s = 0.3 + rand() * 0.8;
    rocks.push({ p: new Vector3(rand() * level.length, 0.05, side * (hw + 0.7 + rand() * 4)), s: new Vector3(s, side > 0 ? s * 0.5 : s, s), ry: rand() * 6, tint: 0.8 + rand() * 0.4 });
  }
  scatter(new DodecahedronGeometry(1, 0), surfaces.material(0x7f8a83, { kind: 'stone', scale: 0.45, space: 'world', moss: 0.6 }), rocks);

  for (const { p, s } of trunks) contact.add(p.x, p.z, 0.4 * s.x, 0.4 * s.x, true, 1.1, 0.85);
  for (const { p, s } of rocks) contact.add(p.x, p.z, s.x * 0.75, s.x * 0.75, true, 0.55 * s.x + 0.2, 0.8);

  // Far mountains.
  for (let i = 0; i < 16; i++) {
    const h = 26 + rand() * 24;
    const m = new Mesh(new ConeGeometry(16 + rand() * 12, h, 5), new MeshBasicMaterial({ color: new Color(0x93b2a4).offsetHSL(0, 0, rand() * 0.08), fog: false }));
    m.position.set(-50 + i * 17, h / 2 - 10, -92 - rand() * 25);
    m.rotation.y = rand() * 3;
    scene.add(m);
  }

  // Solid boxes: exactly the volumes the simulation collides with.
  const wood = surfaces.material(0xa87842, { kind: 'wood', scale: 0.8, space: 'local' });
  const band = surfaces.material(0x6b4826, { kind: 'wood', scale: 1.3, space: 'local', worn: true });
  const stone = surfaces.material(0x8d958c, { kind: 'stone', scale: 0.35, space: 'world', moss: 0.7 });
  const moss = surfaces.material(0x55803a, { kind: 'moss', scale: 0.5, space: 'world' });
  const bark = surfaces.material(0x6e4c30, { kind: 'bark', scale: 0.6, space: 'local', moss: 0.8, cutEnds: true });
  const rope = surfaces.material(0xc9a866, { kind: 'bark', scale: 2, space: 'world', small: true });
  const ropes: Item[] = [];
  for (const b of level.boxes) {
    contact.add(b.x, b.z, b.w / 2 - 0.05, b.d / 2 - 0.05, false, 0.45 + b.h * 0.35, 0.85);
    const g = new Group();
    g.position.set(b.x, 0, b.z);
    const add = (geo: BufferGeometry, m: Material, x: number, y: number, z: number) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    if (b.look === 'log') {
      const along = b.w >= b.d;
      // As wide as the box players stand on, so nobody floats beside the log.
      const trunk = new CylinderGeometry(b.h / 2, b.h / 2, Math.max(b.w, b.d), 14);
      if (along) trunk.scale(1, 1, b.d / b.h); else trunk.scale(b.w / b.h, 1, 1);
      const o = add(trunk, bark, 0, b.h / 2, 0);
      if (along) o.rotation.z = Math.PI / 2; else o.rotation.x = Math.PI / 2;
    } else if (b.look === 'ropes' || b.look === 'net') {
      add(new BoxGeometry(b.w - 0.06, b.h, b.d - 0.02), wood, 0, b.h / 2, 0);
      add(wornBox(b.w + 0.1, 0.18, b.d), band, 0, b.h - 0.09, 0);
      for (let z = -b.d / 2 + 0.1; z <= b.d / 2; z += (b.d - 0.2) / 5) add(wornBox(b.w + 0.08, b.h, 0.2), band, 0, b.h / 2, z);
      const across = new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0));
      const thick = b.look === 'net' ? 0.028 : 0.045;
      const gap = b.look === 'net' ? 0.45 : 1.35;
      for (const side of [-1, 1]) {
        const x = b.x + side * (b.w / 2 + 0.07);
        for (let z = b.z - b.d / 2 + gap / 2; z < b.z + b.d / 2; z += gap) ropes.push({ p: new Vector3(x, b.h / 2, z), s: new Vector3(thick, b.h, thick) });
        if (b.look === 'net') for (let y = 0.3; y < b.h; y += gap) ropes.push({ p: new Vector3(x, y, b.z), s: new Vector3(thick, b.d, thick), q: across });
        else for (let z = b.z - b.d / 2 + gap / 2; z < b.z + b.d / 2; z += gap) for (let y = 0.5; y < b.h; y += 0.55) ropes.push({ p: new Vector3(x, y, z), s: new Vector3(thick * 2, 0.12, thick * 2) }); // knots
      }
    } else if (b.look === 'crate') {
      add(new BoxGeometry(b.w - 0.08, b.h - 0.04, b.d - 0.08), wood, 0, b.h / 2, 0);
      for (const s of [-1, 1]) { add(wornBox(b.w, 0.14, b.d), band, 0, b.h / 2 + s * (b.h / 2 - 0.07), 0); add(wornBox(0.16, b.h, b.d + 0.02), band, s * (b.w / 2 - 0.08), b.h / 2, 0); }
    } else {
      add(new BoxGeometry(b.w, b.h - 0.15, b.d), stone, 0, (b.h - 0.15) / 2, 0);
      add(new BoxGeometry(b.w + 0.2, 0.16, b.d + 0.2), moss, 0, b.h - 0.08, 0);
      if (b.look === 'ruin') add(new BoxGeometry(b.w * 0.3, b.h * 0.4, 0.08), std(0x6d756d), 0, b.h * 0.5, b.d / 2 + 0.02);
    }
    scene.add(g);
  }

  if (ropes.length > 0) scatter(new CylinderGeometry(1, 1, 1, 6), rope, ropes);

  // Finish lines of the training stages: a banner between two posts, and a chequered strip.
  for (const { finishX } of level.zones) {
    if (finishX === undefined) continue;
    const white = std(0xf2efe4);
    const post = std(0x4b5a3c);
    const cloth = std(0xf2b01e, { side: DoubleSide });
    const put = (geo: BufferGeometry, m: Material, y: number, z: number, x = 0) => { const o = new Mesh(geo, m); o.position.set(finishX + x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); };
    for (const z of [-hw - 0.2, hw + 0.2]) put(new CylinderGeometry(0.1, 0.12, 5.2, 8), post, 2.6, z);
    put(new BoxGeometry(0.06, 0.8, hw * 2 + 0.4), cloth, 4.7, 0);
    for (let i = 0; i < 28; i++) put(new BoxGeometry(0.4, 0.02, 0.5), i % 2 ? white : post, 0.012, -hw + 0.25 + i * 0.5, i % 2 ? 0.2 : -0.2);
  }

  // Ruined columns around the boss arena.
  const boss = level.zones.at(-1)!;
  if (boss.id === 'boss') for (let x = boss.triggerX - 2; x <= boss.gateX + 4; x += 6) {
    const h = 3 + rand() * 4;
    const c = new Mesh(new CylinderGeometry(0.6, 0.75, h, 8), stone);
    c.position.set(x, h / 2, -hw - 1.2);
    c.castShadow = true;
    contact.add(x, -hw - 1.2, 0.75, 0.75, true, 0.9, 0.85);
    scene.add(c);
  }

  // The end of the level: a flagpole, and behind it a small fort nobody can reach.
  const flag = new Group();
  flag.position.x = level.flagX;
  const cloth = new Mesh(new PlaneGeometry(CLOTH.w, CLOTH.h, 14, 1).translate(CLOTH.w / 2 + 0.07, 0, 0), new MeshStandardMaterial({ map: clothTexture(), roughness: 0.8, side: DoubleSide }));
  const rest = Float32Array.from(cloth.geometry.getAttribute('position').array);
  {
    const metal = std(0xd8dde0, { metalness: 0.5, roughness: 0.4, flatShading: false });
    const gold = std(0xf2b01e, { metalness: 0.6, roughness: 0.35, flatShading: false });
    const dark = std(0x2b2f2c);
    const put = (geo: BufferGeometry, m: Material, x: number, y: number, z = 0) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; flag.add(o); };
    put(new CylinderGeometry(0.07, 0.09, FLAG.pole, 12), metal, 0, FLAG.pole / 2);
    put(new SphereGeometry(0.2, 16, 12), gold, 0, FLAG.pole + 0.12);
    put(new CylinderGeometry(0.5, 0.6, 0.12, 16), stone, 0, 0.06);
    const fort = 6.5;
    put(new BoxGeometry(4, 3.4, 7), stone, fort, 1.7);
    put(new BoxGeometry(0.1, 2.2, 1.6), dark, fort - 2.02, 1.1);
    for (const z of [-3.6, 3.6]) { put(new BoxGeometry(1.8, 5, 1.8), stone, fort - 1.4, 2.5, z); put(new BoxGeometry(2.1, 0.25, 2.1), moss, fort - 1.4, 5.1, z); }
    for (let z = -2.4; z <= 2.4; z += 1.2) put(new BoxGeometry(0.5, 0.6, 0.6), stone, fort - 1.75, 3.7, z);
    contact.add(level.flagX, 0, 0.6, 0.6, true, 0.6, 0.8);
    contact.add(level.flagX + fort, 0, 2, 3.5, false, 1.4, 0.85);
  }
  cloth.castShadow = true;
  cloth.rotation.y = -0.6; // seen from the side and from behind the player
  cloth.position.y = CLOTH.top;
  flag.add(cloth);
  scene.add(flag);

  surfaces.contactMap.value = contact.texture();

  const gate = new Group();
  const energy = new MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.28, side: DoubleSide, depthWrite: false });
  const field = new Mesh(new PlaneGeometry(hw * 2, 3), energy);
  field.rotation.y = Math.PI / 2;
  field.position.y = 1.5;
  gate.add(field);
  for (const z of [-hw, hw]) { const p = new Mesh(new BoxGeometry(0.4, 3.4, 0.4), std(0x39424a, { metalness: 0.6 })); p.position.set(0, 1.7, z); p.castShadow = true; gate.add(p); }
  gate.visible = false;
  scene.add(gate);

  return {
    gate,
    apply({ foliage, props: strewnProps }) {
      for (const mesh of plants) {
        const quads = mesh.geometry.index!.count / 6;
        mesh.visible = foliage.on && foliage.intensity > 0;
        mesh.geometry.setDrawRange(0, Math.ceil(quads * Math.min(1, foliage.intensity)) * 6);
      }
      for (const { mesh, max } of props) mesh.count = strewnProps.on ? Math.floor(max * Math.min(1, strewnProps.intensity)) : 0;
    },
    setGate(x) { gate.visible = x !== null; if (x !== null) gate.position.x = x + 0.6; },
    update(time, dt = 0, taken = false) {
      energy.opacity = 0.2 + Math.sin(time * 5) * 0.08;
      cloth.position.y = taken ? Math.max(CLOTH.low, cloth.position.y - FLAG.slide * dt) : CLOTH.top;
      const p = cloth.geometry.getAttribute('position');
      for (let i = 0; i < p.count; i++) { const x = rest[i * 3]!; p.setZ(i, Math.sin(x * 3.2 - time * 6) * 0.13 * (x / CLOTH.w)); }
      p.needsUpdate = true;
      cloth.geometry.computeVertexNormals();
    },
  };
}
