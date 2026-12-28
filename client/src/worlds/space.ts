import { Color, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { actor, floater, giant, gunTurret, joint, solid, target } from '../game/actors';
import { humanoid } from '../game/models';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, ring, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

const HULL = { metal: 0.6, rough: 0.35 };

const space: WorldModule = {
  textures: ['metal', 'stone'],
  light: {
    sun: { height: 36, side: 65, color: 0xffffff, strength: 1 }, haze: 0x080a18, haziness: 0, sky: { type: 'painted', top: 0x04050f, middle: 0x0b1030, bottom: 0x05040f, disc: { color: 0xfff6e0, size: 1.2 }, stars: 1.6, nebula: 0x3a1f7a },
    fill: { above: 0x8fa8ff, below: 0x7a4ab8, strength: 1.1 }, bounce: 0x2a2f4a,
  },
  weather: { count: 260, color: 0xbcd0ff, size: 0.05, velocity: [-1.8, 0, 0.2], sway: 0.2, opacity: 0.7, light: true },
  music: {
    bpm: 140, root: 38, scale: [0, 2, 3, 5, 7, 8, 11],
    bass: '0.00.0.05.55.5.4', lead: '7.9.b...a.9.8...b.c.e...d.b.9...', pad: [[0, 2, 4], [5, 7, 9], [3, 5, 7], [4, 6, 8]],
    kick: 'x...x...x...x...', snare: '....x.......x..x', hat: 'x.xxx.xxx.xxx.xx', voice: { bass: 'sawtooth', lead: 'square', pad: 'sawtooth', bright: 2800, ring: 0.34 },
  },
  hazards: {
    gravity: { ground: 'flow', dark: 0x2a1a6a, bright: 0xa88aff, opacity: 0.75, glow: 0.5 },
    laser: { ground: 'plate', rise: 'beam', dark: 0x39425a, bright: 0xff2f5a, glow: 1 },
  },
  strike: 0xff8a40,
  enemies: {
    cyborg: () => humanoid({ suit: 0x2b3346, vest: 0x9aa8c0, skin: 0xb8c4d8, accent: 0xff3a6a, gun: true, bulk: 1.1, dress: ({ head, torso }) => { solid(head, bake(ball(0.26, 0, 0x9aa8c0, [-0.03, 0.06, 0]), cone(0.05, 0.3, 4, 0x5a6478, [-0.1, 0.3, 0.16]), cone(0.05, 0.3, 4, 0x5a6478, [-0.1, 0.3, -0.16])), 0, 0, 0, HULL); solid(torso, bake(box(0.3, 0.24, 0.3, 0x5a6478, [0.02, 0.62, 0.36]), box(0.3, 0.24, 0.3, 0x5a6478, [0.02, 0.62, -0.36]), cyl(0.09, 0.13, 0.6, 7, 0x5a6478, [-0.4, 0.3, 0.13]), cyl(0.09, 0.13, 0.6, 7, 0x5a6478, [-0.4, 0.3, -0.13])), 0, 0, 0, HULL); } }),
    blade: () => actor((body) => {
      const b = joint(body, 0, 0.95);
      solid(b, bake(cone(0.34, 1, 5, 0x39425a, [0, -0.35, 0], [Math.PI, 0, 0]), ball(0.32, 0, 0x9aa8c0, [0, 0.35, 0], [1, 1.1, 0.9]), cone(0.09, 0.5, 4, 0x9aa8c0, [-0.1, 0.8, 0], [0, 0, 0.3])), 0, 0, 0, HULL);
      const eye = solid(b, box(0.06, 0.09, 0.3, 0xffffff), 0.28, 0.38, 0, { glow: 2.2, color: 0x4ae8ff });
      const blades = [-1, 1].map((z) => { const g = joint(b, 0, 0.12, z * 0.4); solid(g, bake(box(1.15, 0.2, 0.05, 0xffffff, [0.6, 0, 0]), cone(0.14, 0.4, 4, 0xffffff, [1.32, 0, 0], [0, 0, -1.57], [1, 1, 0.3])), 0, 0, 0, { glow: 1.3, color: 0x4ae8ff }); return g; });
      return (p, m) => { b.position.y = 0.95 + Math.sin(p.time * 4) * 0.06; blades.forEach((g, i) => { g.rotation.z = 1 - m.strike * 1 + m.windup * 0.5; g.rotation.y = (i ? 1 : -1) * (m.windup * 0.6 - m.strike * 0.25); }); b.rotation.z = -m.strike * 0.5 + m.windup * 0.25; eye.scale.y = 1 + m.windup; };
    }),
    probe: () => floater({ finish: HULL, body: bake(ball(0.33, 1, 0xa8b6cc), ring(0.56, 0.06, 0x5a6478, [0, 0, 0], [1.2, 0, 0]), box(0.05, 0.05, 1.7, 0x5a6478), box(0.5, 0.03, 0.4, 0x2f5aa8, [0, 0, 0.85]), box(0.5, 0.03, 0.4, 0x2f5aa8, [0, 0, -0.85])), glow: { geo: ball(0.15, 1, 0xffffff, [0.26, 0, 0]), color: 0xff3a6a, strength: 2.2 } }),
    obelisk: () => gunTurret({ y: 1.55, muzzle: 0.3, color: 0xb07aff, finish: HULL, base: bake(cyl(0.45, 0.7, 0.35, 4, 0x39425a, [0, 0.17, 0], [0, 0.78, 0]), cyl(0.22, 0.46, 1.4, 4, 0x1c2236, [0, 0.95, 0], [0, 0.78, 0])), head: bake(cone(0.4, 0.75, 4, 0x39425a, [0, 0.42, 0], [0, 0.78, 0]), cone(0.4, 0.45, 4, 0x39425a, [0, -0.2, 0], [Math.PI, 0.78, 0])) }),
    voidmage: () => humanoid({ suit: 0x1a1433, vest: 0x3a2a70, skin: 0x0e0a1c, accent: 0xb07aff, gun: false, dress: ({ head, torso, armR }) => { solid(head, bake(cone(0.34, 0.8, 7, 0x3a2a70, [-0.08, 0.24, 0], [0, 0, 0.25]))); solid(torso, bake(cone(0.5, 1.15, 8, 0x241a4a, [-0.02, -0.32, 0]))); solid(armR, bake(cyl(0.03, 0.04, 1.7, 5, 0x9aa8c0, [0.05, -0.5, 0], [0, 0, 1.45])), 0, 0, 0, HULL); solid(armR, ball(0.19, 1, 0xffffff, [0.95, -0.6, 0]), 0, 0, 0, { glow: 2, color: 0xb07aff }); } }),
    shieldcore: () => target({ y: 1.8, color: 0x5ab0ff, spin: 1.3, bob: 0.1, finish: HULL, frame: bake(cyl(1.2, 1.5, 0.4, 6, 0x39425a, [0, 0.2, 0]), ...[0, 1, 2].flatMap((i) => [box(0.3, 1.5, 0.3, 0x9aa8c0, [Math.cos(i * 2.09) * 1.25, 1, Math.sin(i * 2.09) * 1.25], [-Math.sin(i * 2.09) * -0.2, 0, Math.cos(i * 2.09) * -0.2]), box(0.24, 1.4, 0.24, 0x9aa8c0, [Math.cos(i * 2.09) * 1.15, 2.4, Math.sin(i * 2.09) * 1.15], [-Math.sin(i * 2.09) * 0.5, 0, Math.cos(i * 2.09) * 0.5])])), core: bake(ball(0.62, 0, 0xffffff), ring(0.95, 0.06, 0xffffff, [0, 0, 0], [1.57, 0, 0]), ring(1.05, 0.05, 0xffffff, [0, 0, 0], [0.7, 0.4, 0])) }),
    overlord: () => giant({ finish: HULL, shoulder: [0, 4.1, 1.35], hip: [-0.1, 1.9, 0.6], neck: [0.2, 4.75], core: { x: 0.72, y: 3.3, r: 0.36, color: 0xff2f6a }, eyes: { x: 0.36, y: 0.02, z: 0.16, size: 0.12 },
      torso: bake(cyl(0.95, 0.6, 1.9, 7, 0x1c2236, [0, 3.3, 0], [0, 0, 0], [0.85, 1, 1.15]), box(0.4, 1.1, 1.3, 0x9aa8c0, [0.5, 3.6, 0], [0, 0, 0.12]), cyl(0.62, 0.75, 0.4, 7, 0xd8b04a, [0, 2.25, 0]), box(0.5, 0.35, 0.9, 0xd8b04a, [0.2, 4.35, 0]), ...[-1, 1].flatMap((z) => [0, 1, 2].map((i) => box(0.16, 2.6 - i * 0.4, 0.5, i % 2 ? 0x5a2a7a : 0x7a3aa8, [-0.7, 3.3 - i * 0.35, z * (0.45 + i * 0.42)], [z * -0.18 * (i + 1), 0, 0.14])))),
      head: bake(ball(0.44, 0, 0x9aa8c0), box(0.3, 0.3, 0.6, 0x1c2236, [0.24, -0.12, 0]), ...[-2, -1, 0, 1, 2].map((i) => cone(0.09, 0.85 - Math.abs(i) * 0.14, 4, 0xd8b04a, [-0.1, 0.6, i * 0.19], [i * 0.2, 0, 0.12]))),
      arm: bake(ball(0.6, 0, 0xd8b04a, [0, 0.05, 0.1]), cone(0.2, 0.9, 4, 0x9aa8c0, [0, 0.6, 0.3], [0.5, 0, 0]), cyl(0.24, 0.28, 1.4, 7, 0x1c2236, [0, -0.85, 0]), cyl(0.34, 0.42, 1.2, 7, 0x9aa8c0, [0.05, -1.95, 0]), ball(0.32, 0, 0x1c2236, [0.08, -2.7, 0]), box(0.2, 2.4, 0.12, 0x7a3aa8, [0.35, -2.8, 0.1], [0, 0, 0.35])),
      leg: bake(cyl(0.34, 0.4, 1, 7, 0x1c2236, [0, -0.45, 0]), cyl(0.36, 0.46, 0.9, 7, 0x9aa8c0, [0.05, -1.25, 0]), box(0.95, 0.28, 0.62, 0xd8b04a, [0.18, -1.76, 0])),
      more: (body) => {
        const halo = solid(body, bake(ring(1.35, 0.08, 0xffffff, [0, 0, 0], [0, 1.57, 0]), ...Array.from({ length: 8 }, (_, i) => cone(0.1, 0.6, 4, 0xffffff, [0, Math.cos(i * 0.785) * 1.6, Math.sin(i * 0.785) * 1.6], [i * 0.785, 0, 0]))), -1, 4.6, 0, { glow: 1.5, color: 0xb05aff });
        return (p, m) => { halo.rotation.x = p.time * 0.5 + m.windup * 1.2; halo.scale.setScalar(1 + m.windup * 0.25); };
      } }),
  },
  build(kit) {
    const { rand, surfaces, hw, level } = kit;
    kit.ground({ path: { kind: 'metal', color: 0x7a86a0, scale: 0.2 }, side: { kind: 'metal', color: 0x4c5670, scale: 0.26 }, far: 0x333c54, width: 5.6, wind: 0, ragged: 0.03, wet: 0.2 }, { strip: hw + 1.9 });
    const hull = kit.painted({ metalness: 0.5, roughness: 0.4 });
    const n = (every: number) => Math.ceil((level.length + 24) / every);
    const row = (every: number, z: number) => Array.from({ length: n(every) }, (_, i) => ({ ...kit.item(-11 + i * every, 0, z, 1), ry: 0 }));
    // The walkway: its thickness, its rails and its lights.
    kit.scatter(bake(box(4, 1.2, 0.5, 0x39425a, [0, -0.62, 0]), box(3.9, 0.12, 0.6, 0x9aa8c0, [0, -0.08, 0]), box(0.4, 2, 0.7, 0x2b3346, [-1.8, -1.2, 0])), hull, [...row(4, hw + 2), ...row(4, -hw - 2)]);
    kit.scatter(bake(cyl(0.05, 0.05, 1, 6, 0x9aa8c0, [-1.9, 0.5, 0]), box(4, 0.07, 0.07, 0x9aa8c0, [0, 1, 0]), box(4, 0.05, 0.05, 0x5a6478, [0, 0.55, 0])), hull, row(4, -hw - 1.6));
    const strip = kit.glowing(0x4ab8ff, 1.8);
    kit.scatter(box(2.6, 0.05, 0.08, 0xffffff), strip, [...row(4, hw + 0.8), ...row(4, -hw - 0.8)].map((i) => ({ ...i, p: i.p.clone().setY(0.02) })), false);
    // Ribs of the station below and behind.
    kit.scatter(bake(box(0.8, 9, 0.8, 0x2b3346, [0, -4.6, 0]), box(0.5, 0.5, 14, 0x39425a, [0, -2.6, 6])), hull, row(14, -hw - 2.6));
    const pylon = bake(cyl(0.5, 0.9, 1.2, 6, 0x39425a, [0, 0.4, 0]), cyl(0.18, 0.34, 6, 6, 0x9aa8c0, [0, 3.6, 0]), box(0.16, 0.16, 2.6, 0x5a6478, [0, 5, 0]), box(2, 1.2, 0.08, 0x2f5aa8, [0, 5, 1.4]), box(2, 1.2, 0.08, 0x2f5aa8, [0, 5, -1.4]));
    const pylons = kit.landmarks(pylon, hull, 17, -hw - 3.6, { offset: 5, sway: 0.5 });
    const beacon = kit.glowing(0xff3a5a, 2);
    for (const p of pylons) { const l = new Mesh(ball(0.2, 1, 0xffffff), beacon); l.position.y = 6.8; p.add(l); }
    kit.moving.push((t) => { beacon.emissiveIntensity = Math.sin(t * 3) > 0.4 ? 2.6 : 0.4; strip.emissiveIntensity = 1.6 + Math.sin(t * 2) * 0.3; });
    // Modules of the fortress.
    kit.landmarks(bake(cyl(2.4, 2.4, 9, 12, 0x8a96b0, [0, 0, 0], [0, 0, 1.57]), ...[-3, 0, 3].map((x) => cyl(2.55, 2.55, 0.5, 12, 0x39425a, [x, 0, 0], [0, 0, 1.57])), cone(2.4, 1.8, 12, 0x5a6478, [5.4, 0, 0], [0, 0, -1.57]), box(1.4, 3, 0.4, 0x39425a, [-2, 3, 0]), ...[0, 1, 2, 3].map((i) => box(0.6, 0.45, 0.1, 0xffe0a0, [-2.4 + i * 1.6, 0.6, 2.42]))), hull, 36, -hw - 12, { offset: 18, sway: 0.5 }).forEach((m, i) => { const y = 1.5 + (i % 2) * 2.5; kit.moving.push((t) => { m.position.y = y + Math.sin(t * 0.4 + i) * 0.3; }); });
    // The ring that turns behind everything.
    const wheel = new Mesh(bake(ring(30, 1.8, 0x5a6684), ring(25, 0.5, 0x39425a), ...Array.from({ length: 12 }, (_, i) => box(5.4, 1, 1, 0x8a96b0, [Math.cos(i * 0.5236) * 27.5, Math.sin(i * 0.5236) * 27.5, 0], [0, 0, i * 0.5236])), ...Array.from({ length: 36 }, (_, i) => box(1.2, 0.7, 0.3, 0xffe2a0, [Math.cos(i * 0.1745) * 30, Math.sin(i * 0.1745) * 30, 1.85], [0, 0, i * 0.1745 + 1.57]))), kit.painted({ metalness: 0.3, roughness: 0.6 }));
    wheel.position.set(level.length * 0.5, 14, -78); wheel.rotation.y = 0.35; kit.scene.add(wheel);
    kit.moving.push((t) => { wheel.rotation.z = t * 0.03; });
    const planet = (x: number, y: number, z: number, r: number, c: number, glow: number) => { const m = new Mesh(ball(r, 5, 0xffffff), new MeshStandardMaterial({ color: c, emissive: glow, emissiveIntensity: 0.25, roughness: 1, fog: false })); m.position.set(x, y, z); kit.scene.add(m); return m; };
    planet(level.length * 0.22, -12, -130, 42, 0x3f74b8, 0x1a3a78);
    planet(level.length * 0.9, 30, -140, 14, 0xc88a5a, 0x4a2a1a);
    const belt = kit.scatter(rock(1, 0xffffff), surfaces.material(0x7d7686, { kind: 'stone', scale: 0.4, space: 'local' }), Array.from({ length: kit.count(130) }, () => ({ ...kit.item(-30 + rand() * (level.length + 70), 0, 0, 0.3 + rand() ** 3 * 2.8, new Color().setHSL(0.72, 0.08, 0.5 + rand() * 0.3)), p: new Vector3(-30 + rand() * (level.length + 70), -6 + rand() * 20, -hw - 9 - rand() * 36) })), false);
    kit.moving.push((t) => { belt.position.x = Math.sin(t * 0.05) * 6; belt.position.y = Math.sin(t * 0.2) * 0.4; });

    const gold = surfaces.material(0xc8a04a, { kind: 'metal', scale: 1.2, space: 'local', worn: true });
    const plate = surfaces.material(0x8f9cb8, { kind: 'metal', scale: 0.6, space: 'local' });
    return {
      crate: (b, add) => { dress.crate(plate, gold)(b, add); add(box(b.w * 0.5, 0.1, 0.04, 0xffffff), strip, 0, b.h * 0.55, b.d / 2 + 0.01); },
      ruin: dress.slab(surfaces.material(0x55607c, { kind: 'metal', scale: 0.4, space: 'world' }), gold, 0.18),
      log: dress.barrier(plate, strip),
    };
  },
};
export default space;
