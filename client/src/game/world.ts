import {
  AmbientLight, BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, DirectionalLight, DodecahedronGeometry, DoubleSide, Fog, Group, HemisphereLight,
  IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Scene, SphereGeometry, Vector3, BackSide, type BufferGeometry, type Material,
} from 'three';
import type { Level } from '@sgmo/shared';

/** Repeatable pseudo-random numbers: both players see the same jungle. */
function rng(seed: number) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

export interface World { sun: DirectionalLight; gate: Group; setGate(x: number | null): void; follow(x: number, time: number): void }

export function buildWorld(scene: Scene, level: Level, high: boolean): World {
  const rand = rng(20261);
  const hw = level.halfWidth;
  scene.background = new Color(0xa9d3b4);
  scene.fog = new Fog(0xa9d3b4, 34, 92);
  scene.add(new HemisphereLight(0xe6fff0, 0x3a4a22, 1.5), new AmbientLight(0xffffff, 0.35));
  const sun = new DirectionalLight(0xfff0c8, 2.6);
  sun.castShadow = high;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 22, bottom: -22, near: 1, far: 80 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const sky = new Mesh(new SphereGeometry(190, 24, 12), new MeshBasicMaterial({ side: BackSide, fog: false, vertexColors: true, depthWrite: false }));
  {
    const pos = sky.geometry.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const top = new Color(0x4fa3c7);
    const low = new Color(0xcfe9c4);
    for (let i = 0; i < pos.count; i++) low.clone().lerp(top, Math.max(0, Math.min(1, pos.getY(i) / 110))).toArray(colors, i * 3);
    sky.geometry.setAttribute('color', new BufferAttribute(colors, 3));
  }
  scene.add(sky);

  // Ground: dirt path in the middle, grass at the sides, small bumps outside the playable strip.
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
      if (out > 0) pos.setY(i, Math.sin(x * 0.35 + z) * 0.35 * Math.min(1, out / 4) + (z < 0 ? out * 0.12 : -out * 0.06));
      const path = Math.max(0, 1 - Math.abs(z + Math.sin(x * 0.12) * 1.6) / 4.4);
      const c = grass.clone().lerp(deep, Math.min(1, out / 10)).lerp(dirt, Math.min(1, path * 1.7));
      c.offsetHSL(0, 0, (rand() - 0.5) * 0.045);
      c.toArray(colors, i * 3);
    }
    ground.setAttribute('color', new BufferAttribute(colors, 3));
    ground.computeVertexNormals();
  }
  const floor = new Mesh(ground, new MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  floor.receiveShadow = true;
  scene.add(floor);

  const std = (color: number, extra: object = {}) => new MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...extra });
  const scatter = (geo: BufferGeometry, material: Material, items: { p: Vector3; s: Vector3; ry: number; tint?: number }[], shadow = true) => {
    const mesh = new InstancedMesh(geo, material, items.length);
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, m.compose(it.p, q.setFromAxisAngle(up, it.ry), it.s));
      if (it.tint !== undefined) mesh.setColorAt(i, new Color(1, 1, 1).multiplyScalar(it.tint));
    });
    mesh.castShadow = shadow && high;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  };

  // Trees behind the path; only low plants in front, so nothing hides the fight.
  const n = high ? 230 : 110;
  const trunks: Parameters<typeof scatter>[2] = [];
  const crowns: Parameters<typeof scatter>[2] = [];
  const crowns2: Parameters<typeof scatter>[2] = [];
  for (let i = 0; i < n; i++) {
    const x = -20 + rand() * (level.length + 50);
    const z = -hw - 2.5 - rand() ** 1.6 * 30;
    const h = 5 + rand() * 6;
    const y = (-z - hw) * 0.12;
    trunks.push({ p: new Vector3(x, y + h / 2 - 0.4, z), s: new Vector3(1, h, 1), ry: rand() * 6 });
    const s = 1.7 + rand() * 1.5;
    crowns.push({ p: new Vector3(x, y + h, z), s: new Vector3(s, s * 0.75, s), ry: rand() * 6, tint: 0.7 + rand() * 0.5 });
    crowns2.push({ p: new Vector3(x + rand() * 2 - 1, y + h + s * 0.5, z + rand()), s: new Vector3(s * 0.7, s * 0.6, s * 0.7), ry: rand() * 6, tint: 0.85 + rand() * 0.5 });
  }
  scatter(new CylinderGeometry(0.2, 0.36, 1, 6), std(0x6b4a2f), trunks);
  scatter(new IcosahedronGeometry(1, 0), std(0x2f7d3b), crowns);
  scatter(new IcosahedronGeometry(1, 0), std(0x4da24a), crowns2);

  const leaves: Parameters<typeof scatter>[2] = [];
  for (let i = 0; i < (high ? 420 : 170); i++) {
    const front = rand() < 0.35;
    const x = -14 + rand() * (level.length + 30);
    const z = front ? hw + 1.4 + rand() * 7 : -hw - 0.9 - rand() * 4;
    const s = front ? 0.35 + rand() * 0.35 : 0.5 + rand() * 0.8;
    for (let k = 0; k < 3; k++) leaves.push({ p: new Vector3(x, front ? -0.1 : 0.2, z), s: new Vector3(s, s * 1.3, s * 0.35), ry: (k / 3) * Math.PI + rand(), tint: 0.7 + rand() * 0.7 });
  }
  const frond = new ConeGeometry(0.8, 1.6, 4);
  frond.translate(0, 0.6, 0);
  scatter(frond, std(0x3f9a45), leaves, false);

  const rocks: Parameters<typeof scatter>[2] = [];
  for (let i = 0; i < 60; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const s = 0.3 + rand() * 0.8;
    rocks.push({ p: new Vector3(rand() * level.length, 0.05, side * (hw + 0.7 + rand() * 4)), s: new Vector3(s, side > 0 ? s * 0.5 : s, s), ry: rand() * 6, tint: 0.8 + rand() * 0.4 });
  }
  scatter(new DodecahedronGeometry(1, 0), std(0x7f8a83), rocks);

  // Far mountains.
  for (let i = 0; i < 16; i++) {
    const h = 26 + rand() * 24;
    const m = new Mesh(new ConeGeometry(16 + rand() * 12, h, 5), new MeshBasicMaterial({ color: new Color(0x6fa58e).offsetHSL(0, 0, rand() * 0.08), fog: false }));
    m.position.set(-50 + i * 17, h / 2 - 10, -92 - rand() * 25);
    m.rotation.y = rand() * 3;
    scene.add(m);
  }

  // Solid boxes: exactly the volumes the simulation collides with.
  const wood = std(0xa87842);
  const band = std(0x5b3d20);
  const stone = std(0x8d958c);
  const moss = std(0x4f8a45);
  const bark = std(0x6e4c30);
  for (const b of level.boxes) {
    const g = new Group();
    g.position.set(b.x, 0, b.z);
    const add = (geo: BufferGeometry, m: Material, x: number, y: number, z: number) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    if (b.look === 'log') {
      const along = b.w >= b.d;
      const o = add(new CylinderGeometry(b.h / 2, b.h / 2, Math.max(b.w, b.d), 9), bark, 0, b.h / 2, 0);
      if (along) o.rotation.z = Math.PI / 2; else o.rotation.x = Math.PI / 2;
      add(new BoxGeometry(b.w * 0.9, 0.12, b.d * 0.9), moss, 0, b.h - 0.05, 0);
    } else if (b.look === 'crate') {
      add(new BoxGeometry(b.w - 0.08, b.h - 0.04, b.d - 0.08), wood, 0, b.h / 2, 0);
      for (const s of [-1, 1]) { add(new BoxGeometry(b.w, 0.14, b.d), band, 0, b.h / 2 + s * (b.h / 2 - 0.07), 0); add(new BoxGeometry(0.16, b.h, b.d + 0.02), band, s * (b.w / 2 - 0.08), b.h / 2, 0); }
    } else {
      add(new BoxGeometry(b.w, b.h - 0.15, b.d), stone, 0, (b.h - 0.15) / 2, 0);
      add(new BoxGeometry(b.w + 0.2, 0.16, b.d + 0.2), moss, 0, b.h - 0.08, 0);
      add(new BoxGeometry(b.w * 0.3, b.h * 0.4, 0.08), std(0x6d756d), 0, b.h * 0.5, b.d / 2 + 0.02);
    }
    scene.add(g);
  }

  // Ruined columns around the boss arena.
  const boss = level.zones.at(-1)!;
  for (let x = boss.triggerX - 2; x <= boss.gateX + 4; x += 6) {
    const h = 3 + rand() * 4;
    const c = new Mesh(new CylinderGeometry(0.6, 0.75, h, 8), stone);
    c.position.set(x, h / 2, -hw - 1.2);
    c.castShadow = true;
    scene.add(c);
  }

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
    sun, gate,
    setGate(x) { gate.visible = x !== null; if (x !== null) gate.position.x = x + 0.6; },
    follow(x, time) {
      sun.position.set(x - 12, 30, 16);
      sun.target.position.set(x, 0, 0);
      sky.position.x = x;
      energy.opacity = 0.2 + Math.sin(time * 5) * 0.08;
    },
  };
}
