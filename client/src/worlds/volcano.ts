import { Mesh, MeshBasicMaterial } from 'three';
import { actor, floater, giant, joint, solid } from '../game/actors';
import { groundCover } from '../game/hazardView';
import { humanoid } from '../game/models';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, ring, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

const LAVA = { ground: 'liquid', dark: 0x5e0f02, bright: 0xffa21f, glow: 1.5 } as const;

const volcano: WorldModule = {
  textures: ['stone', 'dirt', 'metal', 'bark'],
  light: {
    sun: { height: 30, side: 20, color: 0xffc49a, strength: 1.25 }, haze: 0x5a2c22, haziness: 1.1, warmth: [0.7, 0.2, 0.03],
    sky: { type: 'painted', top: 0x170c12, middle: 0x8a3018, bottom: 0x4a1408, disc: { color: 0xff7a30, size: 1.8 }, nebula: 0x451a10 }, fill: { above: 0xe8c8c0, below: 0xd8704c, strength: 1.35 }, bounce: 0x7a2a10,
  },
  weather: { count: 620, color: 0xff7a24, size: 0.07, velocity: [0.35, 1.3, 0.1], sway: 0.8, opacity: 0.95, light: true },
  music: {
    bpm: 136, root: 33, scale: [0, 1, 3, 5, 6, 8, 10],
    bass: '00.000.000.0101.', lead: '7.......8.7.....a...9.8.7.......', pad: [[0, 3], [1, 4], [0, 3], [4, 7]],
    kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hat: '..x...x...x...x.', voice: { bass: 'sawtooth', lead: 'sawtooth', pad: 'sawtooth', bright: 1100, ring: 0.45 },
  },
  hazards: { lava: LAVA, geyser: { ground: 'plate', rise: 'plume', dark: 0x7a1a04, bright: 0xffb02e, glow: 1.6 } },
  strike: 0xff5a14,
  enemies: {
    imp: () => humanoid({ suit: 0x4a1c1a, vest: 0x2a1a1c, skin: 0xc8402a, accent: 0xff7a1f, gun: false, bulk: 0.86, dress: ({ head, armR, torso }) => { solid(head, bake(cone(0.07, 0.34, 5, 0x1c1214, [0, 0.24, 0.13], [0.4, 0, 0]), cone(0.07, 0.34, 5, 0x1c1214, [0, 0.24, -0.13], [-0.4, 0, 0]))); solid(armR, bake(...[-1, 0, 1].map((z) => cone(0.035, 0.24, 4, 0xffffff, [0.1, -0.6, z * 0.06], [Math.PI, 0, 0]))), 0, 0, 0, { glow: 1.6, color: 0xff7a1f }); solid(torso, bake(cone(0.05, 0.7, 5, 0xc8402a, [-0.45, -0.1, 0], [0, 0, 2.2]))); } }),
    spitter: () => actor((body) => {
      const trunk = joint(body, 0, 0.75);
      solid(trunk, bake(ball(0.6, 0, 0x33262a, [-0.1, 0, 0], [1.1, 0.9, 1]), ...[0, 1, 2, 3, 4].map((i) => cone(0.13, 0.5, 5, 0x1e1618, [-0.25 - (i % 2) * 0.2, 0.5, (i - 2) * 0.2], [0, 0, 0.5]))));
      const mouth = solid(trunk, bake(ball(0.3, 1, 0xffffff, [0.42, 0.12, 0])), 0, 0, 0, { glow: 2, color: 0xff6a14 });
      const legs = [-1, 1].map((z) => { const g = joint(body, 0, 0.6, z * 0.42); solid(g, bake(cyl(0.14, 0.18, 0.6, 6, 0x33262a, [0, -0.3, 0]), box(0.4, 0.14, 0.28, 0x1e1618, [0.06, -0.54, 0]))); return g; });
      return (p, m) => { legs.forEach((l, i) => { l.rotation.z = (i ? 1 : -1) * m.walk * 0.6; }); trunk.rotation.z = m.windup * 0.45 - m.strike * 0.25; mouth.scale.setScalar(1 + m.windup * 0.25 + Math.sin(p.time * 8) * 0.03); };
    }),
    ember: () => floater({ body: bake(ball(0.3, 0, 0x2a1a18, [0, 0, 0]), ...[0, 1, 2, 3, 4].map((i) => rock(0.1, 0x3a2420, [Math.cos(i * 1.26) * 0.55, Math.sin(i * 2) * 0.15, Math.sin(i * 1.26) * 0.55]))), glow: { geo: bake(ball(0.34, 0, 0xffffff, [0, 0, 0], [1, 1, 1], [0.5, 0.5, 0]), cone(0.24, 0.7, 6, 0xffffff, [-0.1, 0.4, 0], [0, 0, 0.3]), cone(0.14, 0.5, 6, 0xffffff, [-0.24, 0.25, 0.14], [0.3, 0, 0.6])), color: 0xff7a1a, strength: 1.5 }, more: (b) => (p) => { b.rotation.y = Math.sin(p.time * 2) * 0.5; } }),
    magmite: () => actor((body) => {
      const b = joint(body, 0, 0.42);
      solid(b, bake(...[0, 1, 2, 3, 4, 5, 6].map((i) => rock(0.2, 0x2b2022, [Math.cos(i * 0.9) * 0.27, Math.sin(i * 1.7) * 0.22, Math.sin(i * 0.9) * 0.27]))));
      const g = solid(b, ball(0.32, 1, 0xffffff), 0, 0, 0, { glow: 1.8, color: 0xff4a10 });
      return (p, m) => { if (p.moving) b.rotation.z = -p.time * 9; b.position.y = 0.42 + Math.abs(m.walk) * 0.22; b.scale.setScalar(1 + m.windup * 0.55); g.scale.setScalar(1 + Math.sin(p.time * 10) * 0.08 + m.windup * 0.3); };
    }),
    drill: () => actor((body) => {
      solid(body, bake(...[0, 1, 2, 3].flatMap((i) => [box(0.24, 3.4, 0.24, 0x6a4a3a, [Math.cos(i * 1.57 + 0.78) * 0.95, 1.6, Math.sin(i * 1.57 + 0.78) * 0.95], [-Math.sin(i * 1.57 + 0.78) * 0.22, 0, Math.cos(i * 1.57 + 0.78) * 0.22])]), box(1.7, 0.5, 1.7, 0xc06a26, [0, 2.9, 0]), box(1, 0.6, 1, 0x3b3436, [0, 3.4, 0]), ...Array.from({ length: 8 }, (_, i) => rock(0.3, 0x2b2022, [Math.cos(i * 0.785) * 1.25, 0.1, Math.sin(i * 0.785) * 1.25]))), 0, 0, 0, { metal: 0.4, rough: 0.6 });
      const bit = solid(body, bake(cyl(0.34, 0.34, 1.4, 8, 0x8a8f94, [0, 1.9, 0]), ...[0, 1, 2, 3, 4].map((i) => cyl(0.6 - i * 0.1, 0.5 - i * 0.1, 0.2, 7, 0xb4babf, [0, 1.25 - i * 0.24, 0], [0, i * 0.5, 0.08]))), 0, 0, 0, { metal: 0.7, rough: 0.35 });
      const heat = solid(body, ring(0.75, 0.14, 0xffffff, [0, 0.2, 0], [1.57, 0, 0]), 0, 0, 0, { glow: 2, color: 0xff6a14 });
      return (p) => { bit.rotation.y = p.time * 7; bit.position.y = Math.sin(p.time * 3) * 0.12; heat.scale.setScalar(1 + Math.sin(p.time * 6) * 0.06); };
    }),
    magmatitan: () => giant({ shoulder: [0.1, 3.8, 1.65], hip: [-0.1, 1.6, 0.8], neck: [0.5, 4.2], core: { x: 0.95, y: 2.9, r: 0.62, color: 0xff5a14 }, eyes: { x: 0.52, y: 0.06, z: 0.22, size: 0.16 },
      torso: bake(rock(1.5, 0x2e2326, [0, 2.8, 0], [1, 1.1, 1.3]), rock(0.9, 0x3b2c2e, [-0.5, 3.6, 0.8]), rock(0.9, 0x3b2c2e, [-0.5, 3.6, -0.8]), ...Array.from({ length: 7 }, (_, i) => cone(0.32, 1.3, 5, 0x1c1416, [-0.8, 3.6 + (i % 2) * 0.4, (i - 3) * 0.4], [0, 0, 0.6]))),
      head: bake(rock(0.62, 0x3b2c2e), box(0.5, 0.25, 0.8, 0x1c1416, [0.3, -0.35, 0]), cone(0.18, 0.9, 5, 0x1c1416, [0, 0.55, 0.45], [0.6, 0, 0]), cone(0.18, 0.9, 5, 0x1c1416, [0, 0.55, -0.45], [-0.6, 0, 0])),
      arm: bake(rock(0.72, 0x3b2c2e), rock(0.5, 0x2e2326, [0, -0.9, 0], [0.9, 1.3, 0.9]), rock(0.85, 0x3b2c2e, [0.1, -2.3, 0], [0.9, 1.2, 0.9])),
      leg: bake(rock(0.6, 0x2e2326, [0, -0.5, 0], [0.9, 1.3, 0.9]), rock(0.65, 0x3b2c2e, [0.15, -1.3, 0], [1.2, 0.55, 1])),
      more: (body) => { const veins = solid(body, bake(...Array.from({ length: 8 }, (_, i) => box(0.09, 0.9, 0.12, 0xffffff, [Math.cos(i * 0.785) * 1.36, 2.8 + Math.sin(i * 2) * 0.5, Math.sin(i * 0.785) * 1.75], [0, -i * 0.785, 0.4 - (i % 3) * 0.4]))), 0, 0, 0, { glow: 1.8, color: 0xff6a14 }); return (p, m) => { veins.material.emissiveIntensity = 1.6 + Math.sin(p.time * 3) * 0.4 + m.windup * 1.5; }; } }),
  },
  build(kit) {
    const { rand, surfaces, hw, level } = kit;
    kit.ground({ path: { kind: 'dirt', color: 0x584846, scale: 0.24 }, side: { kind: 'stone', color: 0x40353a, scale: 0.16 }, far: 0x2a2024, width: 4.8, wind: 1.7 }, { height: (x, z, out) => Math.sin(x * 0.4 + z * 0.7) * 0.45 * Math.min(1, out / 4) + (z < 0 ? Math.min(0.2, out * 0.1) - Math.max(0, Math.min(1.4, (out - 3) * 0.6)) + Math.max(0, out - 11) * 0.35 : -out * 0.05) });
    const river = groundCover(level.length + 120, 11, { ...LAVA, scale: 0.4 });
    river.position.set(level.length / 2, -0.75, -hw - 9);
    kit.scene.add(river);
    kit.moving.push((t) => { river.material.uniforms['uTime']!.value = t * 0.8; });
    // Basalt columns.
    const basalt = bake(...Array.from({ length: 11 }, (_, i) => cyl(0.46, 0.46, 1.4 + ((i * 7) % 5) * 0.55, 6, i % 2 ? 0xffffff : 0xd8d0d4, [(i % 4) * 0.8 - 1.2 + (Math.floor(i / 4) % 2) * 0.4, 0.6 + ((i * 7) % 5) * 0.27, Math.floor(i / 4) * 0.7 - 0.7])));
    const columns = kit.behind(40, (x, z, y) => kit.item(x, y - 0.2, z, 0.6 + rand() * 0.9, 0.8 + rand() * 0.4), { from: 1.7, depth: 1.6, crowd: 1 });
    for (const { p, s } of columns) kit.contact.add(p.x, p.z, 1.3 * s.x, 1 * s.x, true, 0.8, 0.7);
    const rockface = surfaces.material(0x55474c, { kind: 'stone', scale: 0.35, space: 'world' });
    kit.scatter(basalt, rockface, columns.concat(kit.behind(36, (x, z, y) => kit.item(x, y - 0.4, z, 1.3 + rand() * 1.6, 0.7 + rand() * 0.3), { from: 14, depth: 14 })));
    kit.scatter(rock(1, 0xffffff), rockface, kit.verge(70, hw + 0.7, hw + 5, (x, z, y) => kit.item(x, y, z, 0.25 + rand() * (z > 0 ? 0.3 : 0.7), 0.8 + rand() * 0.4)));
    kit.scatter(bake(cyl(0.09, 0.2, 3, 6, 0x1e1614, [0, 1.5, 0]), cyl(0.04, 0.08, 1.4, 5, 0x1e1614, [0.45, 2.4, 0], [0, 0, -0.9]), cyl(0.04, 0.07, 1.2, 5, 0x1e1614, [-0.35, 2.8, 0.1], [0.2, 0, 0.7]), cyl(0.03, 0.06, 0.9, 5, 0x1e1614, [0.1, 2, 0.35], [0.9, 0, 0])), kit.painted(), kit.behind(48, (x, z, y) => kit.item(x, y, z, 0.8 + rand() * 0.8, undefined, 0.2), { from: 1.2, depth: 3.4 }));
    kit.strewn(rock(0.1, 0xffffff), kit.std(0x3a3034), kit.verge(480, 3, 10, (x, z, y) => kit.item(x, y + 0.02, z, 0.5 + rand() * 1.6)));
    // Glowing cracks.
    kit.strewn(bake(box(0.9, 0.012, 0.05, 0xffffff), box(0.5, 0.012, 0.04, 0xffffff, [0.55, 0, 0.12], [0, 0.6, 0]), box(0.4, 0.012, 0.04, 0xffffff, [-0.5, 0, -0.1], [0, 0.8, 0])), kit.glowing(0xff6a1a, 1.5), kit.verge(150, 5.5, 9, (x, z) => kit.item(x, 0.012, z, 0.6 + rand())));

    // The volcano itself, and its smaller brothers.
    kit.mountains(0x3a1c1c, { sides: 6, min: 20, more: 18 });
    const far = (geo: ReturnType<typeof bake>, x: number, y: number, z: number, c: number) => { const m = new Mesh(geo, new MeshBasicMaterial({ color: c, fog: false })); m.position.set(x, y, z); kit.scene.add(m); return m; };
    for (const [x, s] of [[level.length * 0.3, 1.25], [level.length * 0.85, 0.9]] as const) {
      far(cyl(7 * s, 40 * s, 46 * s, 14, 0xffffff), x, 12 * s, -84, 0x2b1416);
      const crater = far(cyl(6.6 * s, 6.6 * s, 1.5, 14, 0xffffff), x, 35 * s, -84, 0xffa030);
      const flows = far(bake(...[-0.5, 0.1, 0.65].map((a, i) => box(1.6 - i * 0.3, 26 - i * 6, 0.6, 0xffffff, [Math.sin(a) * 13, 21 - 7 + i * 2, 17], [-0.62, 0, Math.sin(a) * 0.62]))), x, 0, -84, 0xff5a14);
      flows.scale.setScalar(s);
      const glow = (crater.material as MeshBasicMaterial).color.clone();
      kit.moving.push((t) => { (crater.material as MeshBasicMaterial).color.copy(glow).multiplyScalar(1 + Math.sin(t * 2 + x) * 0.25); });
    }
    const obsidian = surfaces.material(0x4c4046, { kind: 'stone', scale: 0.4, space: 'world' });
    return {
      crate: dress.crate(surfaces.material(0x6c5a50, { kind: 'metal', scale: 0.7, space: 'local' }), surfaces.material(0xb05a26, { kind: 'metal', scale: 1.2, space: 'local', worn: true })),
      ruin: (b, add) => { dress.slab(obsidian, surfaces.material(0x352a30, { kind: 'stone', scale: 0.8, space: 'world' }), 0.2)(b, add); add(box(b.w * 0.7, 0.06, 0.05, 0xffffff), kit.glowing(0xff6a1a, 1.5), 0, b.h * 0.45, b.d / 2 + 0.01).rotation.z = 0.3; },
      log: dress.roll(obsidian, 6),
    };
  },
};
export default volcano;
