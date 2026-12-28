import { Color, Mesh, MeshBasicMaterial } from 'three';
import { actor, chain, crawler, floater, joint, solid, target } from '../game/actors';
import { groundCover } from '../game/hazardView';
import { humanoid } from '../game/models';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, ring, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

const stalk = bake(...Array.from({ length: 5 }, (_, i) => cyl(0.16 - i * 0.012, 0.21 - i * 0.012, 0.85, 8, i % 2 ? 0xc9b4e0 : 0xb79ad4, [Math.sin(i * 0.6) * 0.16, 0.4 + i * 0.78, 0], [0, 0, -0.1 + i * 0.05])));
const cap = bake(ball(1.25, 2, 0xffffff, [0.1, 3.85, 0], [1, 0.5, 1]));
const horn = bake(...Array.from({ length: 7 }, (_, i) => cyl(0.34 - i * 0.045, 0.4 - i * 0.045, 0.9, 7, i % 2 ? 0x4a2c66 : 0x5c3a7e, [i * i * 0.06, 0.4 + i * 0.76, 0], [0, 0, -i * 0.13])));

const alien: WorldModule = {
  textures: ['flesh', 'stone', 'metal'],
  light: {
    sun: { height: 42, side: -35, color: 0xf0dcff, strength: 1 }, haze: 0x4a2a78, haziness: 1, warmth: [0.35, 0.1, 0.4],
    sky: { type: 'painted', top: 0x120a34, middle: 0x7a3a9c, bottom: 0x2a1450, disc: { color: 0xffd2f4, size: 4.5 }, stars: 0.8, nebula: 0x7a1f6a }, fill: { above: 0xc4c4f0, below: 0x5ab8a0, strength: 1.2 }, bounce: 0x4a2a66,
  },
  weather: { count: 480, color: 0x7affc8, size: 0.075, velocity: [0.2, 0.35, 0.1], sway: 1.4, opacity: 0.85, light: true },
  music: {
    bpm: 116, root: 39, scale: [0, 2, 4, 6, 8, 10],
    bass: '0..3..0..5..0.2.', lead: '6..9..8..b..a...7..5..8..6......', pad: [[0, 2, 4], [1, 3, 5], [0, 2, 4], [3, 5, 7]],
    kick: 'x....x....x..x..', snare: '...x.....x....x.', hat: 'x..x..x..x..x.x.', voice: { bass: 'square', lead: 'sine', pad: 'sawtooth', bright: 3800, ring: 0.5 },
  },
  hazards: {
    slime: { ground: 'liquid', dark: 0x0f5a3a, bright: 0x8affb0, glow: 0.7 },
    spores: { ground: 'plate', rise: 'plume', dark: 0x6a1f7a, bright: 0xff7af0, glow: 0.8 },
  },
  strike: 0x9a5aff,
  enemies: {
    stalker: () => humanoid({ suit: 0x3a2358, vest: 0x5a3a86, skin: 0x7ad6a8, accent: 0x7affc8, gun: false, bulk: 0.88, dress: ({ head, torso, armR }) => { solid(head, bake(ball(0.24, 1, 0x7ad6a8, [-0.2, 0.08, 0], [1.6, 0.75, 0.8]), ball(0.07, 1, 0x0a0a18, [0.2, 0.02, 0.09], [0.6, 1.4, 1]), ball(0.07, 1, 0x0a0a18, [0.2, 0.02, -0.09], [0.6, 1.4, 1]))); solid(torso, bake(...[0, 1, 2].map((i) => cone(0.05, 0.36, 4, 0x9ae8c4, [-0.34, 0.15 + i * 0.2, 0], [0, 0, 1.3])))); solid(armR, bake(cone(0.07, 0.8, 4, 0xffffff, [0.12, -0.8, 0], [Math.PI, 0, 0.1])), 0, 0, 0, { glow: 1.1, color: 0x7affc8 }); } }),
    acolyte: () => humanoid({ suit: 0x28204a, vest: 0x8a3a9a, skin: 0x9ad0e8, accent: 0xff6af0, gun: true, dress: ({ head, torso }) => { solid(head, bake(ball(0.27, 1, 0x9ad0e8, [-0.04, 0.12, 0], [1, 1.25, 1]), box(0.1, 0.06, 0.34, 0x0a0a18, [0.2, 0.06, 0]))); solid(torso, bake(cone(0.42, 1, 7, 0x3a2a6a, [-0.03, -0.3, 0]), ring(0.32, 0.05, 0xd8a8ff, [-0.05, 0.56, 0], [1.57, 0, 0]))); } }),
    seer: () => floater({ body: bake(ball(0.42, 1, 0x6a3a8a), ...Array.from({ length: 5 }, (_, i) => cyl(0.02, 0.06, 0.6, 5, 0x8a52aa, [-0.15 + Math.cos(i * 1.25) * 0.2, -0.55, Math.sin(i * 1.25) * 0.22], [Math.sin(i) * 0.25, 0, 0.2])), ball(0.13, 1, 0x0a0a18, [0.47, 0.02, 0], [0.5, 1, 1])), glow: { geo: ball(0.26, 1, 0xffffff, [0.24, 0.02, 0]), color: 0x8affd8, strength: 1.3 } }),
    larva: () => crawler({ y: 0.32, legs: 4, leg: 0x4a2c66, reach: 0.72, long: 0.7, thick: 0.05, pace: 22, body: bake(...[0, 1, 2, 3].map((i) => ball(0.27 - i * 0.03, 1, i % 2 ? 0x9ae06a : 0x7cc850, [0.3 - i * 0.24, 0.04, 0])), ball(0.05, 0, 0x0a0a18, [0.52, 0.12, 0.1]), ball(0.05, 0, 0x0a0a18, [0.52, 0.12, -0.1])), more: (body) => { const g = solid(body, bake(ball(0.24, 1, 0xffffff, [-0.36, 0.16, 0])), 0, 0, 0, { glow: 1.6, color: 0xa8ff4a }); return (p, m) => { g.scale.setScalar(1 + m.windup * 0.9 + Math.sin(p.time * 10) * 0.08); }; } }),
    sporecaster: () => actor((body) => {
      const b = joint(body);
      solid(b, bake(cyl(0.24, 0.38, 1.1, 8, 0xc9b4e0, [0, 0.55, 0]), ...Array.from({ length: 6 }, (_, i) => cyl(0.04, 0.09, 0.5, 5, 0xb79ad4, [Math.cos(i * 1.05) * 0.4, 0.12, Math.sin(i * 1.05) * 0.4], [Math.sin(i * 1.05) * -1, 0, Math.cos(i * 1.05) * 1])), ball(0.05, 0, 0x0a0a18, [0.3, 0.75, 0.11]), ball(0.05, 0, 0x0a0a18, [0.3, 0.75, -0.11])));
      const top = joint(b, 0, 1.1); solid(top, bake(ball(0.68, 1, 0xb03a8a, [0, 0.12, 0], [1, 0.62, 1]), ...Array.from({ length: 6 }, (_, i) => ball(0.12, 0, 0xffd0f4, [Math.cos(i * 1.05) * 0.44, 0.36, Math.sin(i * 1.05) * 0.44]))));
      const g = solid(top, ball(0.2, 1, 0xffffff, [0, 0.5, 0]), 0, 0, 0, { glow: 1.8, color: 0xff7af0 });
      return (p, m) => { b.rotation.z = m.walk * 0.1; b.position.y = Math.abs(m.walk) * 0.08; top.scale.set(1 + m.windup * 0.25, 1 - m.windup * 0.3 + m.strike * 0.4, 1 + m.windup * 0.25); g.scale.setScalar(1 + Math.sin(p.time * 5) * 0.12); };
    }),
    hive: () => target({ y: 1.6, color: 0xa8ff4a, frame: bake(cyl(1, 1.5, 0.6, 9, 0x5a3a7a, [0, 0.3, 0]), ...Array.from({ length: 6 }, (_, i) => cone(0.28, 3.2, 6, i % 2 ? 0x6a4690 : 0x5a3a7a, [Math.cos(i * 1.05) * 1.15, 1.6, Math.sin(i * 1.05) * 1.15], [-Math.sin(i * 1.05) * 0.3, 0, Math.cos(i * 1.05) * 0.3]))), core: bake(ball(0.78, 1, 0xffffff, [0, 0, 0], [1, 1.35, 1]), ...Array.from({ length: 7 }, (_, i) => ball(0.24, 0, 0xffffff, [Math.cos(i * 0.9) * 0.7, Math.sin(i * 1.9) * 0.6, Math.sin(i * 0.9) * 0.7]))), finish: { rough: 0.5 } }),
    hivequeen: () => crawler({ y: 1.9, legs: 3, leg: 0x4a2c66, reach: 3.4, long: 1.8, thick: 0.24, pace: 9, finish: { rough: 0.35 }, body: bake(ball(0.95, 1, 0x7a3f9c, [0.2, 0.35, 0], [0.9, 1.15, 0.95]), ball(1.35, 1, 0x5c2f7e, [-1.6, 0.1, 0], [1.35, 0.95, 1]), ...[0, 1, 2, 3].map((i) => ring(1.2 - i * 0.16, 0.12, 0xc78ae8, [-0.9 - i * 0.5, 0.1, 0], [0, 1.57, 0])), cyl(0.4, 0.62, 1.2, 8, 0x8a4cae, [0.5, 1.4, 0], [0, 0, -0.25])), more: (body) => {
      const head = joint(body, 0.85, 2.1);
      solid(head, bake(ball(0.55, 1, 0x9a5cc0, [0.05, 0, 0], [1.25, 0.9, 1]), ...[-2, -1, 0, 1, 2].map((i) => cone(0.13, 1.25 - Math.abs(i) * 0.15, 5, 0xe6b8ff, [-0.35, 0.6, i * 0.24], [i * 0.3, 0, 0.6])), cone(0.09, 0.5, 4, 0xf4e6ff, [0.6, -0.38, 0.18], [0, 0, 2.6]), cone(0.09, 0.5, 4, 0xf4e6ff, [0.6, -0.38, -0.18], [0, 0, 2.6])), 0, 0, 0, { rough: 0.35 });
      const eyes = solid(head, bake(...[-1, 1].flatMap((z) => [ball(0.15, 1, 0xffffff, [0.52, 0.12, z * 0.28]), ball(0.09, 1, 0xffffff, [0.42, 0.34, z * 0.3])])), 0, 0, 0, { glow: 2, color: 0x8affb0 });
      const sac = solid(body, bake(...Array.from({ length: 7 }, (_, i) => ball(0.34, 1, 0xffffff, [-1.7 + Math.cos(i * 0.9) * 0.75, -0.35 + Math.sin(i * 0.9) * 0.3, Math.sin(i * 1.4) * 1.05]))), 0, 0, 0, { glow: 1.2, color: 0xa8ff4a });
      const arms = [-1, 1].map((z) => { const g = joint(body, 0.75, 1.2, z * 0.7); const c = chain(g, 2, (i) => (i ? bake(cone(0.17, 1.9, 5, 0xe6b8ff, [0, 0.8, 0])) : bake(cyl(0.15, 0.2, 1.2, 6, 0x8a4cae, [0, 0.55, 0]))), 1.1); return { g, c }; });
      return (p, m) => {
        head.rotation.y = Math.sin(p.time * 0.9) * 0.18; head.rotation.z = -m.strike * 0.3 + m.windup * 0.25;
        arms.forEach(({ g, c }, i) => { g.rotation.x = (i ? 1 : -1) * 0.5; g.rotation.z = -0.9 + m.windup * 1.1 - m.strike * 0.5 + Math.sin(p.time * 1.8 + i) * 0.08; c[1]!.rotation.z = -1.5 + m.windup * 0.5 + m.strike * 0.8; });
        eyes.scale.setScalar(1 + m.windup * 0.15); sac.material.emissiveIntensity = 1.1 + Math.sin(p.time * 3) * 0.4 + m.windup;
      };
    } }),
  },
  build(kit) {
    const { rand, surfaces, hw, level } = kit;
    kit.ground({ path: { kind: 'stone', color: 0x9a94a4, scale: 0.18 }, side: { kind: 'flesh', color: 0x6a3a86, scale: 0.22 }, far: 0x3a2460, width: 4.8, wind: 1.9, wet: 0.5 }, { height: (x, z, out) => (Math.sin(x * 0.3 + z * 0.5) * 0.5 + Math.sin(x * 0.7) * 0.2) * Math.min(1, out / 4) + (z < 0 ? out * 0.12 : -out * 0.05) });
    for (const [i, c] of [0xff5ac0, 0x4af0c8, 0xb07aff].entries()) {
      const at = kit.behind(26, (x, z, y) => kit.item(x, y - 0.1, z, 0.6 + rand() ** 2 * 1.7), { from: 1.7, depth: 20 }).concat(kit.front(8, (x, z, y) => kit.item(x, y - 0.05, z, 0.16 + rand() * 0.1)));
      for (const { p, s } of at) kit.contact.add(p.x, p.z, 0.25 * s.x, 0.25 * s.x, true, 0.9, 0.7);
      kit.scatter(stalk, kit.painted(), at);
      const m = kit.glowing(c, 0.55);
      kit.scatter(cap, m, at);
      kit.moving.push((t) => { m.emissiveIntensity = 0.55 + Math.sin(t * 1.4 + i * 2) * 0.18; });
    }
    const horns = kit.behind(40, (x, z, y) => kit.item(x, y - 0.3, z, 0.6 + rand() * 1.3), { from: 1.6, depth: 24 });
    for (const { p, s } of horns) kit.contact.add(p.x, p.z, 0.4 * s.x, 0.4 * s.x, true, 0.9, 0.7);
    kit.scatter(horn, kit.painted({ roughness: 0.4 }), horns);
    kit.scatter(bake(ball(0.42, 1, 0x4a2c66, [0, 0.2, 0], [1, 0.8, 1]), ...Array.from({ length: 5 }, (_, i) => cone(0.13, 0.5, 5, 0x5c3a7e, [Math.cos(i * 1.257) * 0.3, 0.55, Math.sin(i * 1.257) * 0.3], [Math.sin(i * 1.257) * 0.4, 0, -Math.cos(i * 1.257) * 0.4]))), kit.painted({ roughness: 0.4 }), kit.verge(60, hw + 0.9, hw + 5, (x, z, y) => kit.item(x, y - 0.05, z, 0.5 + rand() * (z > 0 ? 0.25 : 0.7))));
    kit.strewn(bake(...[0, 1, 2].map((i) => cone(0.07 - i * 0.012, 0.5 - i * 0.1, 5, 0xffffff, [Math.cos(i * 2.1) * 0.09, 0.2, Math.sin(i * 2.1) * 0.09], [Math.sin(i * 2.1) * 0.3, 0, -Math.cos(i * 2.1) * 0.3]))), kit.glowing(0x6affd8, 0.9), kit.verge(240, 4.6, 12, (x, z, y) => kit.item(x, y, z, 0.4 + rand() * 0.8)));
    kit.strewn(rock(0.1, 0xffffff), kit.std(0x8a76a8), kit.verge(380, 3, 9, (x, z, y) => kit.item(x, y + 0.02, z, 0.5 + rand() * 1.4)));
    const pool = groundCover(level.length + 80, 5, { ground: 'liquid', dark: 0x0f5a4a, bright: 0x7affd0, glow: 0.8, scale: 0.6 });
    pool.position.set(level.length / 2, 1.1, -hw - 9); // laps against the slope
    kit.scene.add(pool); kit.moving.push((t) => { pool.material.uniforms['uTime']!.value = t; });

    // Islands that float.
    const island = bake(cone(3, 4.4, 8, 0x4a3468, [0, -2.2, 0], [Math.PI, 0, 0]), cyl(3.1, 3, 0.6, 8, 0x7a4a9c, [0, 0.2, 0]), cone(0.4, 2.6, 6, 0x5c3a7e, [0.8, 1.7, 0], [0, 0, -0.2]), ball(0.8, 1, 0x4af0c8, [-0.9, 0.9, 0.4], [1, 0.6, 1]));
    kit.landmarks(island, kit.painted(), 19, -hw - 19, { offset: 4, sway: 3 }).forEach((m, i) => { const y = 9 + (i % 3) * 3; m.scale.setScalar(0.8 + (i % 4) * 0.35); kit.moving.push((t) => { m.position.y = y + Math.sin(t * 0.5 + i) * 0.6; }); });
    // Something crashed here.
    kit.landmarks(bake(cyl(3.6, 4.4, 0.7, 18, 0x8d97a8, [0, 1.6, 0]), ball(1.7, 2, 0x55e0d0, [0, 2, 0], [1, 0.7, 1]), ring(4.1, 0.16, 0xc8d2e0, [0, 1.6, 0], [1.57, 0, 0]), ...Array.from({ length: 8 }, (_, i) => box(0.5, 0.16, 0.3, 0xffd040, [Math.cos(i * 0.785) * 3.9, 1.9, Math.sin(i * 0.785) * 3.9], [0, -i * 0.785, 0]))), kit.painted({ metalness: 0.5, roughness: 0.35 }), 64, -hw - 7, { offset: 30 }).forEach((m) => { m.rotation.z = 0.32; m.position.y -= 0.6; });
    kit.mountains(0x54308a, { sides: 4, min: 26, more: 34, wide: 9 });
    const moon = new Mesh(bake(ball(9, 3, 0xffffff), ring(14, 0.9, 0xffffff, [0, 0, 0], [1.25, 0.3, 0])), new MeshBasicMaterial({ color: new Color(0x6ac8c0), fog: false }));
    moon.position.set(level.length * 0.6, 44, -120); kit.scene.add(moon);

    const shell = surfaces.material(0x7a4a9c, { kind: 'flesh', scale: 0.4, space: 'world' });
    return {
      crate: dress.crate(surfaces.material(0x8088a0, { kind: 'metal', scale: 0.7, space: 'local' }), kit.std(0x4af0c8, { emissive: 0x1a8a74, emissiveIntensity: 0.7 })),
      ruin: dress.slab(surfaces.material(0x6a5a8a, { kind: 'stone', scale: 0.35, space: 'world', moss: 0.6, mossKind: 'flesh', mossColor: 0x9a4ab0 }), shell, 0.22),
      log: dress.roll(shell, 10),
    };
  },
};
export default alien;
