import { Color, Vector3 } from 'three';
import { crawler, floater, joint, solid, target } from '../game/actors';
import { fern, grassTuft } from '../game/foliage';
import { groundCover } from '../game/hazardView';
import { humanoid } from '../game/models';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

const claw = (c: number, s = 1) => bake(ball(0.24 * s, 0, c, [0.2 * s, 0, 0], [1.3, 0.8, 0.7]), box(0.36 * s, 0.09 * s, 0.12 * s, c, [0.5 * s, 0.1 * s, 0], [0, 0, 0.35]), box(0.36 * s, 0.09 * s, 0.12 * s, c, [0.5 * s, -0.1 * s, 0], [0, 0, -0.35]));
const crabBody = (c: number, shell: number, s = 1) => bake(ball(0.62 * s, 1, c, [0, 0, 0], [0.85, 0.5, 1.15]), ball(0.5 * s, 0, shell, [-0.05 * s, 0.14 * s, 0], [0.9, 0.55, 1.15]), ...[-1, 1].flatMap((z) => [cyl(0.035 * s, 0.035 * s, 0.3 * s, 5, c, [0.4 * s, 0.32 * s, z * 0.18 * s]), ball(0.08 * s, 1, 0x111111, [0.42 * s, 0.5 * s, z * 0.18 * s])]));

const beach: WorldModule = {
  textures: ['sand', 'stone', 'wood', 'bark', 'metal', 'foliage'],
  light: {
    sun: { height: 55, side: 35, color: 0xffecc4, strength: 0.8 }, haze: 0xaed4de, haziness: 0.55, warmth: [0.3, 0.24, 0.1], sky: { type: 'physical', rayleigh: 0.9, clouds: 0.45 },
    fill: { above: 0xe2f4ff, below: 0xb39a68, strength: 0.85 }, bounce: 0xb59c68,
  },
  music: {
    bpm: 124, root: 43, scale: [0, 2, 4, 5, 7, 9, 10],
    bass: '0.0.4.0.3.3.4.4.', lead: '4.6.7.6.4...2.4.7.9.b.9.7...6...', pad: [[0, 2, 4], [3, 5, 7], [4, 6, 8], [0, 2, 4]],
    kick: 'x...x...x...x...', snare: '....x..x..x.x...', hat: 'xxx.xxx.xxx.xxx.', voice: { bass: 'triangle', lead: 'triangle', pad: 'sine', bright: 3200, ring: 0.3 },
  },
  hazards: {
    tide: { ground: 'liquid', dark: 0x1b7f94, bright: 0xd8f6f2, opacity: 0.8 },
    mine: { ground: 'plate', rise: 'plume', dark: 0x3b3a30, bright: 0xffa030, glow: 1 },
  },
  strike: 0xffb040,
  enemies: {
    marine: () => humanoid({ suit: 0x3d5a63, vest: 0x24414d, skin: 0xb98c66, accent: 0x35d0ff, gun: true, dress: ({ torso, head }) => {
      solid(torso, bake(cyl(0.1, 0.1, 0.46, 8, 0xe0a020, [-0.42, 0.36, 0.11]), cyl(0.1, 0.1, 0.46, 8, 0xe0a020, [-0.42, 0.36, -0.11])));
      solid(head, bake(box(0.1, 0.16, 0.34, 0x0c2430, [0.17, 0.02, 0])));
    } }),
    crab: () => crawler({ body: crabBody(0xd9522e, 0xb23a20), y: 0.5, legs: 3, leg: 0xc04526, reach: 1.1, long: 0.7, more: (body) => {
      const arms = [-1, 1].map((z) => { const g = joint(body, 0.35, 0, z * 0.55); solid(g, claw(0xe56238)); return g; });
      return (p, m) => arms.forEach((a, i) => { a.rotation.z = Math.sin(p.time * 5 + i * 2) * 0.12 + m.windup * 0.9 - m.strike * 0.4; a.rotation.y = (i ? -1 : 1) * -0.25; });
    } }),
    gull: () => floater({ body: bake(ball(0.3, 1, 0xf2f2ee, [0, 0, 0], [1.7, 0.75, 0.8]), ball(0.17, 1, 0xf2f2ee, [0.5, 0.14, 0]), cone(0.07, 0.26, 5, 0xffa21f, [0.74, 0.12, 0], [0, 0, -Math.PI / 2]), box(0.36, 0.04, 0.3, 0x8d979c, [-0.55, 0.04, 0]), ball(0.13, 0, 0x30343a, [0, -0.28, 0]), box(0.05, 0.05, 0.36, 0x111111, [0.58, 0.18, 0])),
      wings: { geo: bake(box(0.36, 0.04, 0.62, 0xe8e8e4, [0, 0, 0.32]), box(0.26, 0.035, 0.42, 0x5d676c, [-0.05, 0.02, 0.8])), x: 0, y: 0.08, z: 0.16, speed: 13, reach: 0.65 } }),
    mortar: () => humanoid({ suit: 0x6a6a45, vest: 0x4d4b30, skin: 0xb98c66, accent: 0xffa030, gun: false, bulk: 1.2, dress: ({ torso }) => { solid(torso, bake(cyl(0.15, 0.19, 1, 10, 0x32382f, [-0.32, 0.72, 0], [0, 0, -0.35]), cyl(0.17, 0.17, 0.1, 10, 0xffa030, [-0.15, 1.18, 0], [0, 0, -0.35])), 0, 0, 0, { metal: 0.4, rough: 0.5 }); } }),
    radar: () => target({ y: 3.05, color: 0x40d8ff, spin: 1.2, frame: bake(cyl(1.1, 1.35, 0.6, 8, 0x5b6a6e, [0, 0.3, 0]), cyl(0.28, 0.45, 2, 8, 0x788b90, [0, 1.5, 0]), ...[0, 1, 2].map((i) => box(0.16, 1.9, 0.16, 0xb8502c, [Math.cos(i * 2.09) * 0.72, 1.2, Math.sin(i * 2.09) * 0.72], [Math.sin(i * 2.09) * 0.4, 0, Math.cos(i * 2.09) * -0.4 * -1]))),
      core: bake(cyl(1.25, 0.35, 0.5, 14, 0xffffff, [0.25, 0, 0], [0, 0, -1.2]), cyl(0.05, 0.05, 1, 5, 0xffffff, [0.6, 0.15, 0], [0, 0, -1.2])) }),
    dreadcrab: () => crawler({ body: bake(crabBody(0x9c2f24, 0x5c6468, 3), box(1.2, 0.7, 1.7, 0x4a5459, [-0.3, 1.1, 0]), cyl(0.18, 0.22, 1.7, 8, 0x2f363a, [0.7, 1.4, 0.45], [0, 0, -1.35]), cyl(0.18, 0.22, 1.7, 8, 0x2f363a, [0.7, 1.4, -0.45], [0, 0, -1.35])), y: 1.5, legs: 4, leg: 0x7c2a20, reach: 3.6, long: 2.4, thick: 0.34, pace: 9, finish: { metal: 0.3, rough: 0.5 }, more: (body) => {
      const arms = [-1, 1].map((z) => { const g = joint(body, 1, 0, z * 1.6); solid(g, claw(0xc23f2c, 3.2)); return g; });
      const eye = solid(body, bake(ball(0.24, 1, 0xffffff, [1.35, 0.55, 0.45]), ball(0.24, 1, 0xffffff, [1.35, 0.55, -0.45])), 0, 0, 0, { glow: 2, color: 0xffb020 });
      return (p, m) => { arms.forEach((a, i) => { a.rotation.z = 0.1 + Math.sin(p.time * 2.4 + i * 2) * 0.1 + m.windup * 1.1 - m.strike * 0.5; a.rotation.y = (i ? -1 : 1) * -0.3; }); eye.scale.setScalar(1 + m.windup * 0.08); };
    } }),
  },
  build(kit) {
    const { rand, surfaces, hw, level } = kit;
    kit.ground({ path: { kind: 'sand', color: 0xb8935c, scale: 0.2 }, side: { kind: 'sand', color: 0xcfae74, scale: 0.13 }, far: 0xc2a670, width: 5.5, wind: 1.2 }, { height: (x, z, out) => (z < 0 ? Math.min(0.25, out * 0.12) - Math.max(0, out - 4) * 0.22 : Math.sin(x * 0.2) * 0.3 * Math.min(1, out / 3) - out * 0.03) });
    const sea = groundCover(level.length + 220, 100, { ground: 'liquid', dark: 0x0b6d8c, bright: 0x6fd0d6, scale: 0.35 });
    sea.position.set(level.length / 2, -0.55, -hw - 57);
    kit.scene.add(sea);
    kit.moving.push((t) => { sea.material.uniforms['uTime']!.value = t * 1.6; sea.position.y = -0.55 + Math.sin(t * 0.8) * 0.08; });

    const palmTrunk = bake(...Array.from({ length: 7 }, (_, i) => cyl(0.15 - i * 0.008, 0.19 - i * 0.008, 0.85, 7, i % 2 ? 0x8a6a45 : 0x755738, [(i * i) * 0.045, 0.4 + i * 0.78, 0], [0, 0, -i * 0.07])));
    const palms = kit.behind(46, (x, z, y) => kit.item(x, y - 0.1, z, 0.85 + rand() * 0.4), { from: 1.6, depth: 4.5, crowd: 1 }).concat(kit.front(10, (x, z, y) => kit.item(x, y - 0.1, z, 0.3), { from: 4 }));
    kit.scatter(palmTrunk, kit.painted(), palms);
    const crowns = palms.map(({ p, s, ry = 0 }) => ({ p: p.clone().add(new Vector3(Math.cos(ry) * 1.75 * s.x, 5.25 * s.y, -Math.sin(ry) * 1.75 * s.x)), s: s.clone().multiplyScalar(2.5), ry: rand() * 6, tint: new Color().setHSL(0.25 + rand() * 0.05, 0.6, 0.28 + rand() * 0.08) }));
    const leafy = surfaces.leafy(kit.graphics.antialias);
    kit.plants.push(kit.scatter(fern(11, rand), leafy, crowns));
    kit.strewn(grassTuft(rand), leafy, kit.verge(420, 6.6, 12, (x, z, y) => kit.item(x, y - 0.03, z, 0.3 + rand() * 0.35, new Color().setHSL(0.17 + rand() * 0.05, 0.45, 0.36))));

    // Defences of the invasion.
    const beam = (turn: [number, number, number]) => box(0.16, 2.3, 0.16, 0x5a4a40, [0, 0.72, 0], turn);
    kit.scatter(bake(beam([0.95, 0, 0]), beam([-0.95, 0.5, 0]), beam([0, 0.3, 0.95])), kit.painted({ metalness: 0.4, roughness: 0.7 }), kit.verge(34, 8, 12.5, (x, z, y) => kit.item(x, y, z, z > 0 ? 0.6 : 0.9 + rand() * 0.3)));
    kit.scatter(bake(...Array.from({ length: 7 }, (_, i) => ball(0.28, 1, i % 2 ? 0xb39a6b : 0xa58c5e, [(i % 4) * 0.5 - 0.75 + (i > 3 ? 0.25 : 0), i > 3 ? 0.42 : 0.17, 0], [1.15, 0.62, 0.8]))), kit.painted(), kit.verge(26, 7.8, 10, (x, z, y) => kit.item(x, y, z, 1)));
    kit.scatter(bake(cyl(0.05, 0.05, 2.3, 6, 0xf4f0e6, [0, 1.15, 0]), ...Array.from({ length: 8 }, (_, i) => cone(0.55, 0.55, 3, i % 2 ? 0xf6efe0 : 0xe2483c, [Math.cos(i * 0.785) * 0.55, 2.2, Math.sin(i * 0.785) * 0.55], [0, i, 0]))), kit.painted(), kit.behind(16, (x, z, y) => kit.item(x, y, z, 1, undefined, 0.25), { from: 1.4, depth: 3 }));
    kit.strewn(bake(cone(0.12, 0.2, 6, 0xf3d9c4, [0, 0.05, 0], [0.9, 0, 0]), ball(0.07, 0, 0xffffff, [0.2, 0.03, 0.1], [1, 0.5, 1])), kit.painted(), kit.verge(260, 3, 10, (x, z, y) => kit.item(x, y, z, 0.6 + rand())));
    kit.scatter(rock(1, 0x8f8a7c), surfaces.material(0xa79f8d, { kind: 'stone', scale: 0.4, space: 'world' }), kit.behind(40, (x, z, y) => kit.item(x, y, z, 0.4 + rand() * 1.1), { from: 4, depth: 16 }));

    const boat = bake(box(7, 1.8, 3, 0x5d6a63, [0, 0.9, 0]), box(0.25, 2.4, 3, 0x46524c, [3.6, 0.8, 0], [0, 0, -0.5]), box(1.6, 1.5, 1.8, 0x77857d, [-2.4, 2.3, 0]), box(0.3, 0.4, 1.4, 0x14222a, [-1.6, 2.6, 0]), cyl(0.05, 0.05, 2.4, 5, 0x333333, [-2.6, 4, 0]));
    const boats = kit.landmarks(boat, kit.painted({ metalness: 0.3, roughness: 0.6 }), 24, -hw - 13, { offset: 8, ry: -1.2, farOnly: true });
    kit.moving.push((t) => boats.forEach((b, i) => { b.position.y = -1.1 + Math.sin(t * 0.9 + i) * 0.15; b.rotation.z = Math.sin(t * 0.7 + i * 2) * 0.03; }));
    kit.landmarks(bake(cyl(2.4, 2.9, 2.2, 8, 0x9a9484, [0, 1.1, 0]), cyl(2.7, 2.7, 0.4, 8, 0x7f7a6c, [0, 2.3, 0]), box(0.4, 0.35, 3, 0x14181a, [0, 1.5, 1.7], [0, 1.57, 0]), cyl(0.12, 0.12, 2, 8, 0x2b3033, [0, 1.5, 3], [1.57, 0, 0])), kit.painted(), 38, -hw - 4.5, { offset: 24 });
    // Fleet on the horizon.
    for (let i = 0; i < 6; i++) for (const m of kit.landmarks(bake(box(22, 3, 4, 0x6f8490, [0, 0, 0]), box(7, 4, 3, 0x7c919d, [-2, 3, 0]), box(1.4, 5, 1.4, 0x667a86, [0, 6, 0])), kit.std(0xffffff, { vertexColors: true }), 1e4, -70 - i * 4, { offset: i * 30 - 10, sway: 0.8, farOnly: true })) m.position.y = 0;

    const metal = surfaces.material(0x6c7a72, { kind: 'metal', scale: 0.5, space: 'local' });
    return {
      crate: dress.crate(surfaces.material(0x7d7a4a, { kind: 'wood', scale: 0.8, space: 'local' }), surfaces.material(0x4b4a2c, { kind: 'wood', scale: 1.3, space: 'local', worn: true })),
      ruin: dress.slab(surfaces.material(0xa8a290, { kind: 'stone', scale: 0.35, space: 'world', moss: 0.35, mossKind: 'sand', mossColor: 0xe0c890 }), surfaces.material(0xcdb585, { kind: 'sand', scale: 0.5, space: 'world' })),
      log: (b, add) => { if (rand() < 0.5) dress.roll(surfaces.material(0x9a7a55, { kind: 'bark', scale: 0.6, space: 'local', cutEnds: true }))(b, add); else dress.barrier(metal, surfaces.material(0xb7a27a, { kind: 'sand', scale: 0.5, space: 'world' }))(b, add); },
    };
  },
};
export default beach;
