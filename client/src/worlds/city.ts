import { Mesh, BoxGeometry, type Material } from 'three';
import { actor, floater, gunTurret, joint, solid, target } from '../game/actors';
import { groundCover } from '../game/hazardView';
import { humanoid } from '../game/models';
import { dress, type SceneKit } from '../game/scenery';
import { ball, bake, box, cyl, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

/** Facade with its windows, and the lit ones apart so they can shine. */
function tower(rand: () => number, w: number, h: number, d: number, wall: number) {
  const parts = [box(w, h, d, wall, [0, h / 2, 0]), box(w + 0.4, 0.5, d + 0.4, 0x2d2c30, [0, h - rand(), 0]), box(w * 0.3, 1.6, d * 0.4, 0x3b3a3e, [w * 0.2, h + 0.7, 0])];
  const lit = [box(0.01, 0.01, 0.01, 0xffffff, [0, h / 2, 0])];
  for (let y = 2; y < h - 1.5; y += 2.2) for (let x = -w / 2 + 1; x < w / 2 - 0.4; x += 1.6) {
    if (rand() < 0.12) continue;
    (rand() < 0.2 ? lit : parts).push(box(0.9, 1.2, 0.08, rand() < 0.5 ? 0x161c26 : 0x232c39, [x, y, d / 2 + 0.03]));
  }
  // Bitten by the war.
  for (let i = 0; i < 4; i++) parts.push(rock(0.9 + rand(), 0x4a4644, [(rand() - 0.5) * w, h + rand() * 0.4, (rand() - 0.5) * d]));
  return { wall: bake(...parts), lit: bake(...lit) };
}
function skyline(kit: SceneKit, material: Material, lamps: Material): void {
  const { rand } = kit;
  for (const [i, wall] of [0x6d5a54, 0x565b66, 0x7a6a58, 0x4c4d57].entries()) {
    const h = 9 + i * 4 + rand() * 3; const t = tower(rand, 7 + i, h, 6, wall);
    for (const row of [0, 1]) {
      const items = Array.from({ length: Math.ceil((kit.level.length + 60) / 40) }, (_, k) => ({ ...kit.item(-24 + k * 40 + i * 10 + row * 5, -0.2, -kit.hw - 9 - row * 12 - rand() * 2, 1 + row * 0.35), ry: (rand() - 0.5) * 0.08 }));
      kit.scatter(t.wall, material, kit.across(items));
      kit.scatter(t.lit, lamps, kit.across(items), false);
    }
  }
}
const car = (c: number) => bake(box(3.4, 0.6, 1.5, c, [0, 0.62, 0]), box(1.8, 0.55, 1.35, c, [-0.15, 1.15, 0]), box(1.82, 0.36, 1.2, 0x10141a, [-0.13, 1.16, 0]), ...[[1.1, 0.7], [1.1, -0.7], [-1.1, 0.7], [-1.1, -0.7]].map(([x, z]) => cyl(0.36, 0.36, 0.24, 10, 0x15151a, [x!, 0.36, z!], [Math.PI / 2, 0, 0])));

const city: WorldModule = {
  textures: ['asphalt', 'stone', 'metal', 'wood'],
  light: {
    sun: { height: 24, side: 40, color: 0xffae78, strength: 1.35 }, haze: 0x9a7468, haziness: 0.9, warmth: [0.6, 0.26, 0.08],
    sky: { type: 'painted', top: 0x38405c, middle: 0xd98a5e, bottom: 0x4a3c3a, disc: { color: 0xffd9a0, size: 2.4 }, nebula: 0x2c1a18 }, fill: { above: 0xa9b4da, below: 0x6a5650, strength: 1.7 }, bounce: 0x4a4240,
  },
  weather: { count: 420, color: 0x55504e, size: 0.09, velocity: [-0.7, -0.35, 0.1], sway: 0.6, opacity: 0.7 },
  music: {
    bpm: 128, root: 36, scale: [0, 2, 3, 5, 7, 8, 10],
    bass: '0.00.0.00.00.3.3', lead: '7.7...a.9...7...5.5...7.4.......', pad: [[0, 2, 4], [5, 7, 9], [3, 5, 7], [4, 6, 8]],
    kick: 'x...x...x...x...', snare: '....x.......x.x.', hat: '..x...x...x...xx', voice: { bass: 'sawtooth', lead: 'sawtooth', pad: 'triangle', bright: 1700, ring: 0.18 },
  },
  hazards: {
    fire: { ground: 'liquid', dark: 0x3a0f04, bright: 0xffa52e, glow: 1.4 },
    steam: { ground: 'plate', rise: 'plume', dark: 0x8b9298, bright: 0xf4f7fa },
  },
  strike: 0xff5a30,
  enemies: {
    rioter: () => humanoid({ suit: 0x3c3a44, vest: 0xb34a28, skin: 0xa87c5c, accent: 0xffcc33, gun: false, dress: ({ head, armR }) => { solid(head, bake(box(0.12, 0.42, 0.06, 0xffcc33, [-0.02, 0.24, 0]))); solid(armR, bake(cyl(0.05, 0.07, 0.85, 6, 0x8b8f94, [0.3, -0.5, 0], [0, 0, 1.4])), 0, 0, 0, { metal: 0.6, rough: 0.4 }); } }),
    sniper: () => humanoid({ suit: 0x2b3038, vest: 0x474f5c, skin: 0xa87c5c, accent: 0xff2f4a, gun: true, bulk: 0.9, dress: ({ torso }) => { solid(torso, bake(cyl(0.03, 0.03, 0.9, 6, 0x15181c, [1.1, 0.38, 0.16], [0, 0, 1.57]), cyl(0.06, 0.06, 0.3, 8, 0x15181c, [0.42, 0.52, 0.16], [0, 0, 1.57]), box(0.06, 1, 0.62, 0x242931, [-0.36, 0.05, 0], [0, 0, 0.12]))); } }),
    copter: () => floater({ y: 0.5, body: bake(ball(0.46, 1, 0x3e4a40, [0, 0, 0], [1.25, 0.85, 0.85]), ball(0.32, 1, 0x11222c, [0.32, 0.06, 0]), box(1, 0.14, 0.12, 0x3e4a40, [-0.85, 0.1, 0]), box(0.2, 0.42, 0.05, 0x3e4a40, [-1.3, 0.26, 0]), cyl(0.04, 0.04, 0.3, 5, 0x222222, [0, 0.48, 0]), box(0.9, 0.05, 0.06, 0x222222, [0, -0.52, 0.28]), box(0.9, 0.05, 0.06, 0x222222, [0, -0.52, -0.28])), spin: [[0, 0.64, 0, 1.9], [-1.32, 0.3, 0.08, 0.4]], glow: { geo: ball(0.09, 1, 0xffffff, [0.4, -0.34, 0]), color: 0xff3020 } }),
    sentry: () => gunTurret({ y: 1.15, muzzle: 1, color: 0xff4030, finish: { metal: 0.5, rough: 0.5 }, base: bake(cyl(0.5, 0.75, 0.5, 8, 0x4b525c, [0, 0.25, 0]), cyl(0.2, 0.25, 0.6, 8, 0x2e333a, [0, 0.75, 0])), head: bake(box(0.8, 0.5, 0.7, 0x5e6772), box(0.5, 0.12, 0.8, 0xd8a326, [0, 0.3, 0]), cyl(0.07, 0.07, 0.8, 8, 0x22262b, [0.65, 0, 0.16], [0, 0, 1.57]), cyl(0.07, 0.07, 0.8, 8, 0x22262b, [0.65, 0, -0.16], [0, 0, 1.57])) }),
    jammer: () => target({ y: 2.6, color: 0xff3d6a, spin: 2.4, frame: bake(box(2.3, 1.1, 1.9, 0x4c535d, [0, 0.55, 0]), box(2.4, 0.18, 2, 0xd8a326, [0, 1.12, 0]), ...[-1, 1].flatMap((s) => [box(0.12, 2.8, 0.12, 0x8a939e, [s * 0.8, 2.4, 0.6], [0, 0, s * 0.13]), box(0.12, 2.8, 0.12, 0x8a939e, [s * 0.8, 2.4, -0.6], [0, 0, s * 0.13])]), box(0.1, 0.1, 1.5, 0x8a939e, [0, 3.7, 0])), core: bake(ball(0.55, 1, 0xffffff), box(1.5, 0.08, 0.2, 0xffffff), box(0.2, 0.08, 1.5, 0xffffff, [0, 0.3, 0])) }),
    behemoth: () => actor((body) => {
      solid(body, bake(box(3.6, 0.9, 2.5, 0x4b5548, [0, 1.25, 0]), box(1.1, 0.8, 2.5, 0x5c6858, [1.9, 1.1, 0], [0, 0, -0.5]), ...[-1, 1].flatMap((s) => [box(4.4, 1, 0.75, 0x23262a, [0, 0.55, s * 1.5]), ...Array.from({ length: 5 }, (_, i) => cyl(0.36, 0.36, 0.8, 8, 0x4a4e52, [-1.6 + i * 0.8, 0.45, s * 1.52], [1.57, 0, 0]))]), box(0.5, 0.5, 1.8, 0xc8442c, [-2, 1.7, 0])), 0, 0, 0, { metal: 0.4, rough: 0.5 });
      const turret = joint(body, -0.2, 2.1);
      solid(turret, bake(cyl(1, 1.35, 0.9, 8, 0x5c6858, [0, 0.2, 0]), box(0.9, 0.5, 1.5, 0x3c453a, [0.5, 0.25, 0]), box(1, 0.5, 0.5, 0x3c453a, [-0.5, 0.8, 1]), box(1, 0.5, 0.5, 0x3c453a, [-0.5, 0.8, -1])), 0, 0, 0, { metal: 0.4, rough: 0.5 });
      const gun = joint(turret, 0.9, 0.3);
      solid(gun, bake(cyl(0.2, 0.26, 2.6, 10, 0x2b302c, [1.3, 0, 0], [0, 0, 1.57]), cyl(0.33, 0.33, 0.5, 10, 0x22262a, [2.5, 0, 0], [0, 0, 1.57])), 0, 0, 0, { metal: 0.5, rough: 0.4 });
      const eye = solid(turret, bake(box(0.1, 0.18, 0.9, 0xffffff, [1.06, 0.6, 0])), 0, 0, 0, { glow: 2, color: 0xff4020 });
      return (p, m) => { body.position.y = p.moving ? Math.sin(p.time * 26) * 0.025 : 0; gun.position.x = 0.9 - m.strike * 0.6 + m.windup * Math.sin(p.time * 45) * 0.04; turret.rotation.y = Math.sin(p.time * 0.8) * 0.12; body.rotation.z = m.strike * 0.05; eye.scale.y = 1 + m.windup * 1.2; };
    }, { big: true }),
  },
  build(kit) {
    const { rand, surfaces, hw, level } = kit;
    kit.ground({ path: { kind: 'asphalt', color: 0x7c7a80, scale: 0.17 }, side: { kind: 'asphalt', color: 0xa89f98, scale: 0.3 }, far: 0x6d6662, width: 6.3, wind: 0, ragged: 0.12, wet: 0.9 }, { height: (_x, _z, out) => Math.min(0.14, out * 2) });
    skyline(kit, kit.painted(), kit.glowing(0xffb45e, 1.1));
    // Street markings.
    kit.scatter(box(1.8, 0.02, 0.16, 0xffffff), kit.std(0xc9c3b4), Array.from({ length: Math.ceil(level.length / 5) }, (_, i) => ({ ...kit.item(i * 5, 0.008, 0, 1), ry: 0 })), false);
    const poles = Array.from({ length: Math.ceil(level.length / 13) + 2 }, (_, i) => ({ ...kit.item(-8 + i * 13, 0, -hw - 1.6, 1, undefined), ry: rand() < 0.2 ? 0.4 : 0 }));
    kit.scatter(bake(cyl(0.07, 0.12, 5.4, 7, 0x2c3036, [0, 2.7, 0]), box(0.1, 0.1, 1.7, 0x2c3036, [0, 5.3, 0.75])), kit.painted({ metalness: 0.4 }), poles);
    kit.scatter(box(0.3, 0.12, 0.7, 0xffffff, [0, 5.22, 1.4]), kit.glowing(0xffd08a, 2), poles, false);
    for (const c of [0x7a2f28, 0x39536b, 0x8a8172]) {
      const at = kit.behind(5, (x, z, y) => ({ ...kit.item(x, y, z, 1), ry: (rand() - 0.5) * 1.4 }), { from: 1.9, depth: 2.4, crowd: 1 });
      for (const { p } of at) kit.contact.add(p.x, p.z, 1.6, 0.8, false, 0.7, 0.8);
      kit.scatter(car(c), kit.painted({ metalness: 0.3, roughness: 0.55 }), at);
    }
    kit.strewn(rock(0.16, 0xffffff), surfaces.material(0x8a827c, { kind: 'stone', scale: 1.2, space: 'world', small: true }), kit.verge(650, 5.2, 11, (x, z, y) => kit.item(x, y + 0.03, z, 0.4 + rand() ** 2 * 1.8, 0.6 + rand() * 0.5)));
    kit.scatter(bake(...Array.from({ length: 9 }, (_, i) => rock(0.3 + (i % 3) * 0.18, i % 2 ? 0x7d7570 : 0x675f5c, [Math.cos(i * 2.4) * i * 0.11, 0.15 + (8 - i) * 0.06, Math.sin(i * 2.4) * i * 0.1])), box(0.09, 1.6, 0.09, 0x6b3b26, [0.2, 0.7, 0], [0.3, 0, 0.5])), kit.painted(), kit.behind(30, (x, z, y) => kit.item(x, y, z, 0.8 + rand() * 0.9), { from: 1.2, depth: 4 }));
    kit.scatter(bake(cyl(0.16, 0.28, 0.6, 8, 0xe8642a, [0, 0.3, 0]), cyl(0.19, 0.22, 0.14, 8, 0xf5f0e8, [0, 0.36, 0]), box(0.5, 0.05, 0.5, 0xe8642a, [0, 0.03, 0])), kit.painted(), kit.front(26, (x, z, y) => kit.item(x, y, z, 0.9), { from: 0.8, depth: 3 }));
    // Fires behind the wrecks.
    for (let x = 6; x < level.length; x += 21) { const f = groundCover(3, 2, { ground: 'liquid', dark: 0x4a1204, bright: 0xffa52e, glow: 1.6 }); f.position.set(x + rand() * 6, 0.17, -hw - 3.4); kit.scene.add(f); kit.moving.push((t) => { f.material.uniforms['uTime']!.value = t * 2; }); }
    // Wires across the street, far enough up to leave the view free.
    for (let x = 10; x < level.length; x += 26) { const w = new Mesh(new BoxGeometry(0.03, 0.03, 16), kit.std(0x1b1b1f)); w.position.set(x, 9.4, -hw - 1); kit.scene.add(w); }

    return {
      crate: dress.crate(surfaces.material(0x6d7480, { kind: 'metal', scale: 0.7, space: 'local' }), surfaces.material(0xd09a2a, { kind: 'metal', scale: 1.2, space: 'local', worn: true })),
      ruin: dress.slab(surfaces.material(0x8c8580, { kind: 'stone', scale: 0.4, space: 'world' }), surfaces.material(0x5f5a58, { kind: 'asphalt', scale: 0.5, space: 'world' })),
      log: dress.barrier(surfaces.material(0xb4b0a8, { kind: 'stone', scale: 0.5, space: 'local' }), kit.std(0xd8552c)),
    };
  },
};
export default city;
