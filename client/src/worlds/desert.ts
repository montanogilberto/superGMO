import { Color, Mesh, MeshBasicMaterial } from 'three';
import { actor, chain, crawler, floater, joint, solid } from '../game/actors';
import { grassTuft } from '../game/foliage';
import { humanoid } from '../game/models';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, ring, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

const cactus = bake(cyl(0.2, 0.24, 2.4, 8, 0x4f7a3c, [0, 1.2, 0]), ball(0.2, 1, 0x4f7a3c, [0, 2.4, 0]), cyl(0.13, 0.13, 0.6, 7, 0x4a7338, [0.35, 1.2, 0], [0, 0, 1.57]), cyl(0.13, 0.13, 0.8, 7, 0x4a7338, [0.62, 1.55, 0]), ball(0.13, 1, 0x4a7338, [0.62, 1.95, 0]), cyl(0.12, 0.12, 0.5, 7, 0x548040, [-0.3, 0.9, 0], [0, 0, 1.57]), cyl(0.12, 0.12, 0.6, 7, 0x548040, [-0.52, 1.15, 0]), ball(0.12, 1, 0x548040, [-0.52, 1.46, 0]), ball(0.09, 0, 0xe85a7a, [0, 2.62, 0]));

const desert: WorldModule = {
  textures: ['sand', 'stone', 'wood', 'metal', 'foliage'],
  light: {
    sun: { height: 46, side: 60, color: 0xffd9a0, strength: 1.15 }, haze: 0xd9b487, haziness: 0.8, warmth: [0.35, 0.2, 0.05], sky: { type: 'physical', rayleigh: 0.7, clouds: 0.12 },
    fill: { above: 0xfff0d8, below: 0xb98a52 }, bounce: 0xa87a42,
  },
  weather: { count: 380, color: 0xe6c690, size: 0.05, velocity: [-3.2, -0.1, 0.4], sway: 0.5, opacity: 0.55 },
  music: {
    bpm: 108, root: 40, scale: [0, 1, 4, 5, 7, 8, 10],
    bass: '0...0.0.0..1..0.', lead: '4.5.4.2.1.0.1...2.4.5.7.5.4.5...', pad: [[0, 4], [0, 4], [1, 5], [0, 4]],
    kick: 'x.....x.x.......', snare: '...x..x....x.xx.', hat: 'x.x.x.x.x.x.x.x.', voice: { bass: 'triangle', lead: 'sawtooth', pad: 'sawtooth', bright: 1300, ring: 0.26 },
  },
  hazards: {
    quicksand: { ground: 'liquid', dark: 0x8a6431, bright: 0xc49a58, opacity: 0.95 },
    sandstorm: { ground: 'flow', dark: 0xc79a5c, bright: 0xffeec4, opacity: 0.6 },
  },
  strike: 0xffa040,
  enemies: {
    raider: () => humanoid({ suit: 0xb08a55, vest: 0x7a4a2c, skin: 0xa3754c, accent: 0xff8a2a, gun: true, dress: ({ head, torso }) => { solid(head, bake(ball(0.26, 1, 0xd9c49a, [-0.03, 0.08, 0], [1, 0.8, 1]), box(0.14, 0.12, 0.42, 0xd9c49a, [0.13, -0.09, 0]))); solid(torso, bake(box(0.05, 0.85, 0.5, 0x8f3f2a, [-0.42, 0.1, 0], [0, 0, 0.2]))); } }),
    scorpion: () => crawler({ body: bake(ball(0.45, 1, 0x7a4320, [0, 0, 0], [1.5, 0.55, 0.9]), box(0.3, 0.2, 0.5, 0x8c5028, [0.55, 0.05, 0])), y: 0.38, legs: 4, leg: 0x6a3818, reach: 1.15, long: 0.9, more: (body) => {
      const base = joint(body, -0.55, 0.1); base.rotation.z = 0.75;
      const tail = chain(base, 6, (i, k) => bake(ball(0.17 - k * 0.06, 0, i % 2 ? 0x8c5028 : 0x7a4320, [0, 0.12, 0], [1, 1.3, 1]), ...(i === 5 ? [cone(0.09, 0.34, 6, 0xffb020, [0.05, 0.36, 0], [0, 0, -0.5])] : [])), 0.26);
      const claws = [-1, 1].map((z) => { const g = joint(body, 0.7, 0, z * 0.35); solid(g, bake(box(0.4, 0.09, 0.09, 0x8c5028, [0.2, 0, z * 0.08]), ball(0.17, 0, 0x9c5c30, [0.5, 0, z * 0.12], [1.5, 0.7, 0.8]))); return g; });
      return (p, m) => { tail.forEach((g, i) => { if (i) g.rotation.z = -0.42 + Math.sin(p.time * 3 + i * 0.5) * 0.04 + m.windup * 0.12 - m.strike * 0.16; }); claws.forEach((c, i) => { c.rotation.y = (i ? -1 : 1) * (-0.2 + m.windup * 0.4); }); };
    } }),
    vulture: () => floater({ body: bake(ball(0.3, 1, 0x3b2c26, [0, 0, 0], [1.6, 0.8, 0.9]), cyl(0.07, 0.1, 0.3, 6, 0xd98a78, [0.48, 0.12, 0], [0, 0, -0.9]), ball(0.13, 1, 0xd98a78, [0.66, 0.2, 0]), cone(0.06, 0.24, 5, 0xe8c050, [0.84, 0.14, 0], [0, 0, -1.9]), box(0.4, 0.04, 0.36, 0x2b1f1a, [-0.58, 0, 0]), ring(0.16, 0.06, 0xe8dcc8, [0.36, 0.08, 0], [0, 1.57, 0])),
      wings: { geo: bake(box(0.5, 0.05, 0.7, 0x4a362c, [0, 0, 0.36]), box(0.42, 0.04, 0.55, 0x241a16, [-0.06, 0.01, 0.95]), box(0.3, 0.03, 0.2, 0x140e0c, [-0.12, 0.01, 1.3])), x: 0, y: 0.08, z: 0.14, speed: 7, reach: 0.5 } }),
    scarab: () => crawler({ body: bake(ball(0.4, 1, 0x1f5a5a, [-0.06, 0.08, 0], [1.1, 0.7, 0.9]), box(0.7, 0.02, 0.03, 0xffc040, [-0.05, 0.36, 0]), ball(0.18, 0, 0x16403f, [0.4, 0, 0]), cone(0.05, 0.3, 5, 0xffc040, [0.56, 0.16, 0], [0, 0, -0.7])), y: 0.3, legs: 3, leg: 0x122f2f, reach: 0.8, long: 0.5, thick: 0.06, finish: { metal: 0.6, rough: 0.3 }, more: (body) => { const g = solid(body, ball(0.2, 1, 0xffffff, [-0.36, 0.08, 0]), 0, 0, 0, { glow: 2, color: 0xffa020 }); return (p, m) => { g.scale.setScalar(1 + m.windup * 0.8 + Math.sin(p.time * 12) * 0.1); }; } }),
    pumpjack: () => actor((body) => {
      solid(body, bake(box(3, 0.4, 1.8, 0x5d4a3a, [0, 0.2, 0]), ...[-1, 1].flatMap((s) => [box(0.18, 2.6, 0.18, 0xb0522c, [0.35, 1.5, s * 0.4], [s * 0.18, 0, 0.18]), box(0.18, 2.6, 0.18, 0xb0522c, [-0.35, 1.5, s * 0.4], [s * 0.18, 0, -0.18])]), box(0.8, 0.9, 1.2, 0x6c6258, [-1, 0.8, 0])), 0, 0, 0, { metal: 0.4, rough: 0.6 });
      const arm = joint(body, 0, 2.8);
      solid(arm, bake(box(3, 0.26, 0.3, 0xc8602f), box(0.5, 1, 0.4, 0xc8602f, [1.5, -0.1, 0], [0, 0, 0.3]), box(0.6, 0.7, 0.7, 0x4c443c, [-1.4, -0.1, 0])), 0, 0, 0, { metal: 0.4, rough: 0.6 });
      const core = solid(body, cyl(0.42, 0.42, 1.5, 10, 0xffffff), 1.1, 1.05, 0, { glow: 1.5, color: 0xffa020 });
      return (p) => { arm.rotation.z = Math.sin(p.time * 1.8) * 0.28; const s = 1 + Math.sin(p.time * 5) * 0.05; core.scale.set(s, 1, s); };
    }),
    sandworm: () => actor((body) => {
      solid(body, bake(...Array.from({ length: 12 }, (_, i) => rock(0.5 + (i % 3) * 0.12, 0xc79a5c, [Math.cos(i * 0.524) * 1.8, 0.1, Math.sin(i * 0.524) * 1.8], [1, 0.6, 1]))));
      const seg = (i: number, k: number) => bake(cyl(1.15 - k * 0.12, 1.25 - k * 0.1, 0.95, 10, i % 2 ? 0xa86a3a : 0xc08048, [0, 0.4, 0]), ...[0, 1, 2, 3].map((j) => cone(0.16, 0.5, 4, 0x5a3420, [Math.cos(j * 1.57 + 0.78) * 1.2, 0.5, Math.sin(j * 1.57 + 0.78) * 1.2], [Math.sin(j * 1.57 + 0.78) * 1.2, 0, Math.cos(j * 1.57 + 0.78) * -1.2])));
      const neck = chain(body, 5, seg, 0.85);
      const head = joint(neck.at(-1)!, 0, 0.9);
      const jaws = [0, 1, 2, 3].map((i) => { const g = joint(head, 0, 0.1); g.rotation.y = i * 1.57; const j = joint(g, 0.55, 0); solid(j, bake(cone(0.62, 1.5, 4, 0x8a4c28, [0.05, 0.65, 0], [0, 0.78, 0], [0.55, 1, 1.2]), ...[0, 1, 2].map((t) => cone(0.07, 0.34, 4, 0xf6ead0, [-0.2, 0.35 + t * 0.35, (t - 1) * 0.12], [0, 0, 1.3])))); return j; });
      const maw = solid(head, ball(0.55, 1, 0xffffff), 0, 0.15, 0, { glow: 2, color: 0xff6a1f });
      return (p, m) => {
        neck.forEach((g, i) => { if (i) { g.rotation.z = -0.1 - Math.sin(p.time * 1.3 + i * 0.6) * 0.06 + m.windup * 0.12 - m.strike * 0.2; g.rotation.x = Math.sin(p.time * 1.1 + i * 0.7) * 0.07; } });
        jaws.forEach((j) => { j.rotation.z = -0.1 - m.windup * 0.55 - m.strike * 0.3 - Math.max(0, Math.sin(p.time * 1.7)) * 0.12; });
        maw.scale.setScalar(1 + m.windup * 0.4);
      };
    }, { big: true, pace: 5 }),
  },
  build(kit) {
    const { rand, surfaces, hw } = kit;
    kit.ground({ path: { kind: 'sand', color: 0xc89a5e, scale: 0.22 }, side: { kind: 'sand', color: 0xddb377, scale: 0.12 }, far: 0xcf9f63, width: 5, wind: 1.8 }, { height: (x, z, out) => (Math.sin(x * 0.13 + z * 0.2) + Math.sin(x * 0.31 - z * 0.11)) * 0.7 * Math.min(1, out / 6) + (z < 0 ? out * 0.1 : -out * 0.05) });
    const sandstone = surfaces.material(0xc07c4a, { kind: 'stone', scale: 0.16, space: 'world' });
    const mesa = bake(cyl(3.4, 4.6, 6, 9, 0xffffff, [0, 3, 0]), cyl(3.7, 3.5, 1.6, 9, 0xe8c8b0, [0, 6.8, 0]), cyl(2.6, 3.4, 2.4, 9, 0xffffff, [0.3, 8.6, 0]));
    kit.scatter(mesa, sandstone, kit.behind(26, (x, z, y) => kit.item(x, y - 0.5, z, 0.6 + rand() * 0.9), { from: 14, depth: 26, crowd: 1 }));
    kit.scatter(cactus, kit.painted(), kit.behind(60, (x, z, y) => kit.item(x, y - 0.05, z, 0.8 + rand() * 0.7), { from: 1.4, depth: 16 }).concat(kit.front(14, (x, z, y) => kit.item(x, y - 0.05, z, 0.35 + rand() * 0.15))));
    const stones = kit.verge(70, hw + 0.7, hw + 7, (x, z, y) => kit.item(x, y, z, 0.3 + rand() * (z > 0 ? 0.35 : 0.9), 0.85 + rand() * 0.3));
    for (const { p, s } of stones) kit.contact.add(p.x, p.z, s.x * 0.7, s.x * 0.7, true, 0.6, 0.7);
    kit.scatter(rock(1, 0xffffff), surfaces.material(0xb87a4c, { kind: 'stone', scale: 0.4, space: 'world', moss: 0.4, mossKind: 'sand', mossColor: 0xdcb078 }), stones);
    kit.strewn(grassTuft(rand), surfaces.leafy(kit.graphics.antialias), kit.verge(360, 5.4, 14, (x, z, y) => kit.item(x, y - 0.02, z, 0.22 + rand() * 0.3, new Color().setHSL(0.12 + rand() * 0.03, 0.42, 0.36))));
    kit.strewn(rock(0.07, 0xffffff), kit.std(0xa87a50), kit.verge(420, 3, 10, (x, z, y) => kit.item(x, y + 0.02, z, 0.5 + rand() * 1.4)));

    // Bones of something that was here first.
    const ribs = bake(...Array.from({ length: 6 }, (_, i) => ring(2 - Math.abs(i - 2) * 0.22, 0.11, 0xeee0c4, [i * 1.05 - 2.6, 0.1, 0], [0, 1.57, 0], Math.PI)), cyl(0.13, 0.13, 6.6, 6, 0xe4d4b4, [0, 2, 0], [0, 0, 1.57]), ball(0.9, 1, 0xf2e6cc, [3.9, 0.9, 0], [1.4, 0.8, 0.9]), ball(0.22, 1, 0x2a2018, [4.5, 1.1, 0.6]), cone(0.16, 1.3, 6, 0xf2e6cc, [3.6, 1.9, 0.5], [0.5, 0, 0.7]), cone(0.16, 1.3, 6, 0xf2e6cc, [3.6, 1.9, -0.5], [-0.5, 0, 0.7]));
    kit.landmarks(ribs, kit.painted(), 46, -hw - 5, { offset: 14, ry: 0.3 });
    // Buried temples.
    kit.landmarks(bake(...[-3, -1, 1, 3].flatMap((x) => [cyl(0.42, 0.5, 4.4, 10, 0xd9b480, [x, 2.2, 0]), box(1.3, 0.35, 1.3, 0xc79c66, [x, 4.5, 0])]), box(8.6, 0.8, 1.5, 0xd9b480, [0, 5, 0]), box(8, 3.6, 0.5, 0xb98a54, [0, 1.8, -1.6]), box(9.4, 0.5, 3, 0xc79c66, [0, 0.1, -0.4])), kit.painted(), 52, -hw - 9, { offset: 36 });
    kit.mountains(0xc99a6e, { sides: 4, min: 18, more: 16, wide: 22 });
    const pyramids = [[12, 26], [48, 34], [96, 22]] as const;
    for (const [x, h] of pyramids) { const m = new Mesh(cone(h * 0.8, h, 4, 0xffffff), new MeshBasicMaterial({ color: 0xc08a56, fog: false })); m.position.set(x, h / 2 - 3, -86); m.rotation.y = 0.5; kit.scene.add(m); }

    return {
      crate: dress.crate(surfaces.material(0xb98a50, { kind: 'wood', scale: 0.8, space: 'local' }), surfaces.material(0x6d4a28, { kind: 'wood', scale: 1.3, space: 'local', worn: true })),
      ruin: dress.slab(surfaces.material(0xd0a46c, { kind: 'stone', scale: 0.3, space: 'world', moss: 0.45, mossKind: 'sand', mossColor: 0xe2bb82 }), surfaces.material(0xdcb27a, { kind: 'sand', scale: 0.5, space: 'world' }), 0.22),
      log: dress.roll(surfaces.material(0xc99c66, { kind: 'stone', scale: 0.4, space: 'local' }), 10),
    };
  },
};
export default desert;
