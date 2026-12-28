import { Color, CylinderGeometry, Euler, IcosahedronGeometry, DodecahedronGeometry, Mesh, Quaternion, Vector3 } from 'three';
import { fallenLeaves, fern, grassTuft, leafBall } from '../game/foliage';
import { colossus, drone, generator, humanoid } from '../game/models';
import { loadMonsters, makeFoe } from '../game/monster';
import { dress, type Item, type SceneKit } from '../game/scenery';
import type { WorldModule } from '../game/worldModule';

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

function trees(kit: SceneKit): void {
  const { rand, surfaces, plants, contact } = kit;
  const trunks: Item[] = [];
  const cores: Item[] = [];
  const crowns: Item[] = [];
  kit.sides((side) => Array.from({ length: Math.floor(kit.count(230) * (side > 0 ? 0.8 : 1)) }, () => {
    const x = -20 + rand() * (kit.level.length + 50);
    const z = side * (kit.hw + 2.5 + rand() ** 1.6 * (side > 0 ? 24 : 30));
    const h = 5 + rand() * 6;
    const y = kit.groundY(x, z);
    const thick = 0.7 + rand() ** 2 * 0.9;
    const lean = new Quaternion().setFromEuler(new Euler((rand() - 0.5) * 0.16, rand() * 6, (rand() - 0.5) * 0.16));
    trunks.push({ p: new Vector3(x, y - 0.3, z), s: new Vector3(thick, h, thick), q: lean });
    const top = new Vector3(0, h - 0.3, 0).applyQuaternion(lean).add(new Vector3(x, y, z));
    const s = (1.9 + rand() * 1.5) * (0.8 + thick * 0.2);
    const tint = new Color().setHSL(0.24 + rand() * 0.07, 0.5 + rand() * 0.14, 0.3 + rand() * 0.09);
    cores.push({ p: top, s: new Vector3(s * 0.7, s * 0.5, s * 0.7), ry: rand() * 6 });
    crowns.push({ p: top, s: new Vector3(s, s * 0.75, s), ry: rand() * 6, tint });
    crowns.push({ p: top.clone().add(new Vector3(rand() * 2.4 - 1.2, s * 0.5, rand() * 1.6 - 0.8)), s: new Vector3(s * 0.7, s * 0.6, s * 0.7), ry: rand() * 6, tint: tint.clone().multiplyScalar(1.15) });
    contact.add(x, z, 0.4 * thick, 0.4 * thick, true, 1.1, 0.85);
  }));
  kit.scatter(trunkGeometry(), surfaces.material(0x6b4a2f, { kind: 'bark', scale: 0.5, space: 'world' }), trunks);
  kit.scatter(new IcosahedronGeometry(1, 0), kit.surfaces.material(0x1c3a1c, { kind: 'moss', scale: 1, space: 'world', plain: true }), cores, false); // dark heart, so the sky does not show through
  const treetops = kit.scatter(leafBall(34, 1.05, false, rand), surfaces.leafy(kit.graphics.antialias), crowns);
  plants.push(treetops);
  // The shadow map gets a third of the leaves: the light on the ground looks the same and costs far less.
  let shown = 0;
  treetops.onBeforeShadow = () => { shown = treetops.geometry.drawRange.count; treetops.geometry.setDrawRange(0, Math.min(shown, 12 * 6)); };
  treetops.onAfterShadow = () => treetops.geometry.setDrawRange(0, shown);
}

function undergrowth(kit: SceneKit): void {
  const { rand, surfaces, contact, hw, level } = kit;
  const leafy = surfaces.leafy(kit.graphics.antialias);
  const ferns: Item[] = [];
  const bushes: Item[] = [];
  for (let i = 0; i < (kit.graphics.sparse ? 170 : 420); i++) {
    const front = rand() < 0.35;
    const x = -14 + rand() * (level.length + 30);
    const z = front ? hw + 1.4 + rand() * 7 : -hw - 0.9 - rand() * 4;
    const s = front ? 0.4 + rand() * 0.35 : 0.6 + rand() * 0.75;
    const tint = new Color().setHSL(0.23 + rand() * 0.08, 0.6 + rand() * 0.15, 0.22 + rand() * 0.09);
    const bush = !front && rand() < 0.4;
    (bush ? bushes : ferns).push({ p: new Vector3(x, kit.groundY(x, z) - 0.05, z), s: bush ? new Vector3(s, s * 0.9, s) : new Vector3(s * 1.15, s, s * 1.15), ry: rand() * 6, tint });
    contact.add(x, z, s * 0.4, s * 0.4, true, s * 0.8, 0.6);
  }
  // The near side only gets small plants above; a camera that stands on the path also sees a forest edge there.
  kit.sides((side) => (side < 0 ? [] : Array.from({ length: kit.graphics.sparse ? 60 : 150 }, () => {
    const x = -14 + rand() * (level.length + 30);
    const z = hw + 0.9 + rand() * 5;
    const s = 0.6 + rand() * 0.75;
    const tint = new Color().setHSL(0.23 + rand() * 0.08, 0.6 + rand() * 0.15, 0.22 + rand() * 0.09);
    const bush = rand() < 0.5;
    (bush ? bushes : ferns).push({ p: new Vector3(x, kit.groundY(x, z) - 0.05, z), s: bush ? new Vector3(s, s * 0.9, s) : new Vector3(s * 1.15, s, s * 1.15), ry: rand() * 6, tint });
    contact.add(x, z, s * 0.4, s * 0.4, true, s * 0.8, 0.6);
  })));
  kit.plants.push(kit.scatter(fern(9, rand), leafy, ferns, false), kit.scatter(leafBall(20, 0.95, true, rand), leafy, bushes, false));

  // Ground props. They stay low and out of the middle of the path, so they never look like cover or hide a pickup.
  /** `from`, `to`: distance from the centre line of the path, which winds; it is about 3.7 wide to each side. */
  const strew = (count: number, from: number, to: number, make: (x: number, z: number, far: number) => Item) => {
    const items: Item[] = [];
    while (items.length < count) {
      const far = rand() ** 1.5;
      const x = -14 + rand() * (level.length + 28);
      const z = (rand() < 0.5 ? -1 : 1) * (from + far * (to - from)) - Math.sin(x * 0.12) * 1.6;
      if (!kit.inBox(x, z)) items.push(make(x, z, far));
    }
    return items;
  };
  kit.strewn(grassTuft(rand), leafy, strew(3000, 3.5, 12, (x, z, far) => {
    const s = 0.16 + rand() * 0.16 + Math.min(0.14, far * 0.4);
    return { p: new Vector3(x, kit.groundY(x, z) - 0.02, z), s: new Vector3(s * 1.3, s, s * 1.3), ry: rand() * 6, tint: new Color().setHSL(0.22 + rand() * 0.06, 0.6, 0.23 + rand() * 0.09) };
  }));
  kit.strewn(fallenLeaves(6, rand), leafy, strew(420, 2.6, 9, (x, z) => ({ p: new Vector3(x, kit.groundY(x, z), z), s: new Vector3(1, 1, 1), ry: rand() * 6, tint: new Color().setHSL(0.05 + rand() * 0.09, 0.65, 0.18 + rand() * 0.12) })));
  kit.strewn(new IcosahedronGeometry(1, 0), surfaces.material(0x9a8f7e, { kind: 'stone', scale: 1.5, space: 'world', small: true }), strew(700, 2.4, 7.5, (x, z) => {
    const s = 0.035 + rand() ** 3 * 0.12;
    return { p: new Vector3(x, kit.groundY(x, z) + s * 0.2, z), s: new Vector3(s * 1.3, s * 0.7, s), ry: rand() * 6, tint: 0.6 + rand() * 0.6 };
  }));
  const twig = new CylinderGeometry(0.012, 0.022, 1, 4);
  twig.rotateZ(Math.PI / 2);
  kit.strewn(twig, surfaces.material(0x7a5d40, { kind: 'bark', scale: 1.5, space: 'world', small: true }), strew(260, 2.8, 8, (x, z) => ({ p: new Vector3(x, kit.groundY(x, z) + 0.03, z), s: new Vector3(0.3 + rand() * 0.6, 1, 1), ry: rand() * 6 })));
}

const jungle: WorldModule = {
  textures: ['dirt', 'grass', 'moss', 'bark', 'wood', 'stone', 'foliage'],
  // Late afternoon: sun low behind the trees, to the left.
  light: {
    sun: { height: 38, side: 52, color: 0xffc890 }, haze: 0x86ab9b, sky: { type: 'physical', rayleigh: 1.6, clouds: 0.35 },
    fill: { above: 0xdcf2e6, below: 0x8a8058 }, bounce: 0x4d5a2c, baked: true,
  },
  music: {
    bpm: 112, root: 38, scale: [0, 2, 3, 5, 7, 8, 10],
    bass: '0..0..0.3..3..4.0..0..0.5..5..4.', lead: '7...9.7.4...5.4.7...a.9.7.......', pad: [[0, 2, 4], [0, 2, 4], [5, 7, 9], [4, 6, 8]],
    kick: 'x..x..x.x..x....', snare: '....x.......x..x', hat: 'x.xxx.xxx.xxx.xx', voice: { bass: 'triangle', lead: 'square', pad: 'sine', bright: 1500, ring: 0.22 },
  },
  hazards: { mud: { ground: 'liquid', dark: 0x2c2012, bright: 0x5d4728, opacity: 0.92 } },
  strike: 0xffa040,
  load: loadMonsters,
  enemies: {
    grunt: () => makeFoe('grunt', () => humanoid({ suit: 0x5a2f2a, vest: 0x8a3b2a, skin: 0x8b7d62, accent: 0xffb020, gun: false, bulk: 1.1 })),
    gunner: () => makeFoe('gunner', () => humanoid({ suit: 0x3a3550, vest: 0x5d4f8f, skin: 0x8b7d62, accent: 0xd070ff, gun: true })),
    boss: () => makeFoe('boss', colossus),
    drone, generator,
  },
  build(kit) {
    const { rand, surfaces, contact, hw, level } = kit;
    const [dirt, grass, deep] = [new Color(0x8f7148), new Color(0x4c8a3a), new Color(0x2c5f2e)];
    kit.terrain({
      material: surfaces.ground(hw),
      height: (x, z, out) => Math.sin(x * 0.35 + z) * 0.35 * Math.min(1, out / 4) + (z < 0 ? out * 0.12 : -out * 0.06),
      color: (x, z, out) => grass.clone().lerp(deep, Math.min(1, out / 10)).lerp(dirt, Math.min(1, 1.7 * Math.max(0, 1 - Math.abs(z + Math.sin(x * 0.12) * 1.6) / 4.4))).offsetHSL(0, 0, (rand() - 0.5) * 0.045),
    });
    trees(kit);
    undergrowth(kit);

    const rocks = Array.from({ length: 60 }, (): Item => {
      const side = rand() < 0.5 ? -1 : 1;
      const s = 0.3 + rand() * 0.8;
      const p = new Vector3(rand() * level.length, 0.05, side * (hw + 0.7 + rand() * 4));
      contact.add(p.x, p.z, s * 0.75, s * 0.75, true, 0.55 * s + 0.2, 0.8);
      return { p, s: new Vector3(s, side > 0 ? s * 0.5 : s, s), ry: rand() * 6, tint: 0.8 + rand() * 0.4 };
    });
    kit.scatter(new DodecahedronGeometry(1, 0), surfaces.material(0x7f8a83, { kind: 'stone', scale: 0.45, space: 'world', moss: 0.6 }), rocks);
    kit.mountains(0x93b2a4);

    const stone = surfaces.material(0x8d958c, { kind: 'stone', scale: 0.35, space: 'world', moss: 0.7 });
    // Ruined columns around the last fight.
    const last = level.zones.at(-1)!;
    if (last.id !== 'fight') for (let x = last.triggerX - 2; x <= last.gateX + 4; x += 6) {
      const h = 3 + rand() * 4;
      const c = new Mesh(new CylinderGeometry(0.6, 0.75, h, 8), stone);
      c.position.set(x, h / 2, -hw - 1.2);
      c.castShadow = true;
      contact.add(x, -hw - 1.2, 0.75, 0.75, true, 0.9, 0.85);
      kit.scene.add(c);
    }
    const bark = surfaces.material(0x6e4c30, { kind: 'bark', scale: 0.6, space: 'local', moss: 0.8, cutEnds: true });
    return {
      crate: dress.crate(surfaces.material(0xa87842, { kind: 'wood', scale: 0.8, space: 'local' }), surfaces.material(0x6b4826, { kind: 'wood', scale: 1.3, space: 'local', worn: true })),
      ruin: dress.slab(stone, surfaces.material(0x55803a, { kind: 'moss', scale: 0.5, space: 'world' })),
      log: dress.roll(bark),
    };
  },
};
export default jungle;
