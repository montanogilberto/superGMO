import { AdditiveBlending, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { actor, chain, floater, joint, solid, target } from '../game/actors';
import { humanoid } from '../game/models';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, ring, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

const CORAL = [0xff6f61, 0xffa24a, 0xd65adb, 0xf2d24a, 0x4ad6c0];
const branch = (c: number) => bake(...Array.from({ length: 9 }, (_, i) => { const a = i * 2.4; const lean = 0.25 + (i % 3) * 0.25; return cyl(0.05, 0.1, 0.9 + (i % 4) * 0.18, 6, i % 2 ? c : new Color(c).offsetHSL(0, 0, 0.08).getHex(), [Math.cos(a) * lean * 0.5, 0.42, Math.sin(a) * lean * 0.5], [Math.sin(a) * lean, 0, -Math.cos(a) * lean]); }));
const kelp = bake(...Array.from({ length: 9 }, (_, i) => box(0.16 - i * 0.008, 0.72, 0.035, i % 2 ? 0x2f7a4a : 0x3f9156, [Math.sin(i * 0.7) * 0.18, 0.34 + i * 0.66, 0], [0, i * 0.5, Math.cos(i * 0.7) * 0.2])), ...Array.from({ length: 8 }, (_, i) => box(0.5, 0.18, 0.02, 0x4aa866, [Math.sin(i * 0.7) * 0.18 + (i % 2 ? 0.25 : -0.25), 0.8 + i * 0.6, 0], [0, i * 0.5, i % 2 ? 0.6 : -0.6])));

const ocean: WorldModule = {
  textures: ['sand', 'stone', 'metal', 'wood'],
  light: {
    sun: { height: 72, side: 20, color: 0x9ff0ff, strength: 0.72 }, haze: 0x0f5a78, haziness: 1.5, warmth: [0.08, 0.3, 0.3],
    sky: { type: 'painted', top: 0x2fa6bd, middle: 0x126583, bottom: 0x06283c }, fill: { above: 0x8fe4f0, below: 0x3c7a78, strength: 1.4 }, bounce: 0x2f6a6a,
  },
  weather: { count: 520, color: 0xd8f8ff, size: 0.08, velocity: [0.1, 0.9, 0], sway: 0.7, opacity: 0.6 },
  music: {
    bpm: 88, root: 41, scale: [0, 2, 4, 6, 7, 9, 11],
    bass: '0.....4.....2...', lead: '7..9..b..9..6...4..6..8..6..4...', pad: [[0, 2, 4, 6], [1, 3, 5], [4, 6, 8], [3, 5, 7]],
    kick: 'x.......x.......', snare: '......x.....x...', hat: '..x..x..x..x..x.', voice: { bass: 'sine', lead: 'triangle', pad: 'sine', bright: 2600, ring: 1.1 },
  },
  hazards: {
    current: { ground: 'flow', dark: 0x2a8fb0, bright: 0xc4f6ff, opacity: 0.6 },
    vent: { ground: 'plate', rise: 'plume', dark: 0x1d4a55, bright: 0xaef4ff, glow: 0.7 },
  },
  strike: 0xffc040,
  enemies: {
    diver: () => humanoid({ suit: 0x1f3d4a, vest: 0xd08a2c, skin: 0x7fc4d8, accent: 0x4affd0, gun: true, bulk: 1.05, dress: ({ head, torso }) => { solid(head, bake(ball(0.31, 1, 0xd9a13c), box(0.1, 0.26, 0.3, 0x0d2f3c, [0.24, 0, 0])), 0, 0, 0, { metal: 0.6, rough: 0.35 }); solid(torso, bake(cyl(0.12, 0.12, 0.55, 8, 0xd9d2b8, [-0.42, 0.36, 0.14]), cyl(0.12, 0.12, 0.55, 8, 0xd9d2b8, [-0.42, 0.36, -0.14]))); } }),
    shark: () => actor((body) => {
      const b = joint(body, 0, 0.75);
      solid(b, bake(ball(0.42, 1, 0x5f7f94, [0.05, 0, 0], [2, 0.85, 0.8]), ball(0.36, 1, 0xdfe9ee, [0.12, -0.12, 0], [1.9, 0.7, 0.75]), cone(0.18, 0.5, 4, 0x4c6a7e, [-0.05, 0.5, 0], [0, 0, 0.5], [1, 1, 0.35]), box(0.34, 0.05, 0.55, 0x4c6a7e, [0.2, -0.12, 0.45], [0.3, 0.5, 0]), box(0.34, 0.05, 0.55, 0x4c6a7e, [0.2, -0.12, -0.45], [-0.3, -0.5, 0]), ball(0.05, 1, 0xff3020, [0.66, 0.1, 0.22]), ball(0.05, 1, 0xff3020, [0.66, 0.1, -0.22]), box(0.36, 0.1, 0.4, 0xffb020, [-0.2, 0.32, 0])));
      const jaw = joint(b, 0.45, -0.14); solid(jaw, bake(box(0.42, 0.08, 0.34, 0xdfe9ee, [0.18, -0.04, 0]), ...[0, 1, 2].flatMap((i) => [-1, 1].map((z) => cone(0.03, 0.1, 4, 0xffffff, [0.1 + i * 0.1, 0.04, z * 0.14])))));
      const tail = joint(b, -0.72); solid(tail, bake(cone(0.22, 0.7, 6, 0x5f7f94, [-0.2, 0, 0], [0, 0, 1.57]), box(0.2, 0.75, 0.05, 0x4c6a7e, [-0.55, 0.06, 0], [0, 0, 0.35])));
      return (p, m) => { tail.rotation.y = Math.sin(p.time * (p.moving ? 11 : 4)) * 0.5; b.rotation.y = -Math.sin(p.time * (p.moving ? 11 : 4)) * 0.1; jaw.rotation.z = -0.1 - m.windup * 0.6 - m.strike * 0.2; b.position.y = 0.75 + Math.sin(p.time * 2.4) * 0.07; };
    }),
    jelly: () => floater({ y: 0.6, body: bake(ball(0.12, 0, 0xffffff)), glow: { geo: bake(ball(0.44, 1, 0xffffff, [0, 0, 0], [1, 0.7, 1]), ring(0.38, 0.05, 0xffffff, [0, -0.18, 0], [1.57, 0, 0])), color: 0xc86bff, strength: 0.75 }, more: (b) => {
      const arms = Array.from({ length: 6 }, (_, i) => { const g = joint(b, Math.cos(i * 1.05) * 0.26, -0.2, Math.sin(i * 1.05) * 0.26); solid(g, bake(...[0, 1, 2].map((k) => cyl(0.03, 0.04, 0.24, 5, 0xe8b8ff, [Math.sin(k) * 0.04, -0.12 - k * 0.22, 0])))); return g; });
      return (p) => { const beat = Math.sin(p.time * 3.4); b.scale.set(1 + beat * 0.08, 1 - beat * 0.12, 1 + beat * 0.08); arms.forEach((a, i) => { a.rotation.z = Math.sin(p.time * 3 + i) * 0.35; a.rotation.x = Math.cos(p.time * 2.6 + i) * 0.35; }); };
    } }),
    urchin: () => actor((body) => {
      const b = joint(body, 0, 0.45);
      solid(b, bake(ball(0.28, 1, 0x3a1c4a), ...Array.from({ length: 22 }, (_, i) => { const y = 1 - (i + 0.5) / 11; const r = Math.sqrt(Math.max(0, 1 - y * y)); const a = i * 2.4; const d = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r); return cone(0.045, 0.42, 4, 0x7a3a9a, [d.x * 0.42, d.y * 0.42, d.z * 0.42], [Math.atan2(d.z, d.y), 0, -Math.asin(Math.max(-1, Math.min(1, d.x)))]); })));
      const g = solid(b, ball(0.3, 0, 0xffffff), 0, 0, 0, { glow: 1.6, color: 0xff4ab0 });
      return (p, m) => { if (p.moving) b.rotation.z = -p.time * 7; b.scale.setScalar(1 + m.windup * 0.6); g.scale.setScalar(1 + Math.sin(p.time * 9) * 0.06 + m.windup * 0.4); };
    }),
    reactor: () => target({ y: 1.75, color: 0x3affd8, bob: 0.12, spin: 0.8, frame: bake(cyl(1.3, 1.5, 0.4, 10, 0x4a6470, [0, 0.2, 0]), cyl(1.1, 1.3, 0.4, 10, 0x4a6470, [0, 3.1, 0]), ...Array.from({ length: 6 }, (_, i) => cyl(0.08, 0.08, 2.7, 6, 0xd08a2c, [Math.cos(i * 1.05) * 1.1, 1.7, Math.sin(i * 1.05) * 1.1])), cyl(0.35, 0.5, 0.6, 8, 0x37505a, [0, 3.5, 0])), core: bake(ball(0.72, 1, 0xffffff), ring(0.85, 0.05, 0xffffff, [0, 0, 0], [1.2, 0, 0]), ring(0.85, 0.05, 0xffffff, [0, 0, 0], [-1.2, 0, 0])) }),
    kraken: () => actor((body) => {
      const head = joint(body, 0, 2.5);
      solid(head, bake(ball(1.45, 2, 0x8a3a5c, [-0.35, 0.6, 0], [1.05, 1.35, 1.05]), ball(1.2, 1, 0xa84a6c, [0.15, -0.5, 0], [1, 0.8, 1.1]), ...Array.from({ length: 10 }, (_, i) => ball(0.14, 0, 0xd87a92, [-0.9 + (i % 4) * 0.4, 1.3 + Math.sin(i) * 0.6, (i % 2 ? 1 : -1) * (0.95 + (i % 3) * 0.12)]))), 0, 0, 0, { rough: 0.35 });
      const eyes = solid(head, bake(ball(0.32, 1, 0xffffff, [0.92, 0.05, 0.62], [0.7, 1, 1]), ball(0.32, 1, 0xffffff, [0.92, 0.05, -0.62], [0.7, 1, 1])), 0, 0, 0, { glow: 1.7, color: 0xffd23a });
      solid(head, bake(box(0.12, 0.46, 0.1, 0x14060c, [1.16, 0.05, 0.62]), box(0.12, 0.46, 0.1, 0x14060c, [1.16, 0.05, -0.62]), cone(0.28, 0.6, 5, 0x2a1a20, [1.15, -0.65, 0], [0, 0, -1.9])));
      const arms = Array.from({ length: 8 }, (_, i) => {
        const a = (i - 3.5) * 0.72; const base = joint(body, Math.cos(a) * 0.8, 1.5, Math.sin(a) * 0.8); base.rotation.y = -a;
        const lean = joint(base); lean.rotation.z = -1.75;
        return chain(lean, 6, (k, t) => bake(cyl(0.3 - t * 0.19, 0.34 - t * 0.19, 0.62, 7, k % 2 ? 0x8a3a5c : 0x9c4466, [0, 0.28, 0]), ball(0.09 - t * 0.04, 0, 0xf0b0bc, [-0.26 + t * 0.15, 0.28, 0])), 0.54, { rough: 0.4 });
      });
      return (p, m) => {
        head.position.y = 2.5 + Math.sin(p.time * 1.6) * 0.12; head.rotation.z = -m.windup * -0.2 - m.strike * 0.2;
        arms.forEach((arm, i) => arm.forEach((g, k) => { if (!k) { g.rotation.z = m.windup * (i > 1 && i < 6 ? 1.1 : 0.3); return; } g.rotation.z = 0.12 + Math.sin(p.time * 2 + i * 1.3 + k * 0.7) * 0.2 + m.windup * 0.16 - m.strike * 0.1; g.rotation.x = Math.sin(p.time * 1.5 + i + k * 0.5) * 0.16; }));
        eyes.scale.setScalar(1 + m.windup * 0.12);
      };
    }, { big: true }),
  },
  build(kit) {
    const { rand, surfaces, hw, level } = kit;
    kit.ground({ path: { kind: 'sand', color: 0xb8b48e, scale: 0.2 }, side: { kind: 'sand', color: 0x7f9a86, scale: 0.14 }, far: 0x3f6f70, width: 5, wind: 1.6 }, { height: (x, z, out) => Math.sin(x * 0.24 + z * 0.33) * 0.55 * Math.min(1, out / 5) + (z < 0 ? out * 0.12 : -out * 0.05) });
    for (const [i, c] of CORAL.entries()) kit.scatter(branch(c), kit.painted({ roughness: 0.7 }), kit.behind(22, (x, z, y) => kit.item(x, y - 0.05, z, 0.8 + rand() * 1.4), { from: 1, depth: 8 }).concat(kit.front(7, (x, z, y) => kit.item(x, y - 0.05, z, 0.4 + rand() * 0.3, undefined, i * 0.02))));
    const brains = kit.verge(46, hw + 0.9, hw + 6, (x, z, y) => kit.item(x, y, z, 0.3 + rand() * (z > 0 ? 0.3 : 0.8), new Color(CORAL[Math.floor(rand() * 5)]!).lerp(new Color(0xffffff), 0.25)));
    for (const { p, s } of brains) kit.contact.add(p.x, p.z, s.x * 0.8, s.x * 0.8, true, 0.6, 0.6);
    kit.scatter(ball(1, 2, 0xffffff, [0, 0, 0], [1, 0.75, 1]), kit.std(0xffffff), brains);
    // Kelp in a few groups, so the forest sways without costing one draw call per plant.
    for (let g = 0; g < 4; g++) { const m = kit.scatter(kelp, kit.painted({ side: DoubleSide }), kit.behind(34, (x, z, y) => kit.item(x, y - 0.1, z, 0.8 + rand() * 0.8), { from: 1.6, depth: 14 }), false); kit.moving.push((t) => { m.rotation.z = Math.sin(t * 0.7 + g * 1.6) * 0.004; m.position.x = Math.sin(t * 0.7 + g * 1.6) * 0.12; }); }
    kit.scatter(rock(1, 0xffffff), surfaces.material(0x55757c, { kind: 'stone', scale: 0.4, space: 'world', moss: 0.4, mossKind: 'sand', mossColor: 0x6f9a78 }), kit.behind(60, (x, z, y) => kit.item(x, y, z, 0.6 + rand() * 2.4), { from: 3, depth: 22 }));
    kit.strewn(bake(cone(0.1, 0.18, 6, 0xf6d8c8, [0, 0.05, 0], [0.9, 0, 0]), ...Array.from({ length: 5 }, (_, i) => cone(0.05, 0.22, 4, 0xff8a5a, [0.3 + Math.cos(i * 1.257) * 0.09, 0.03, Math.sin(i * 1.257) * 0.09], [Math.sin(i * 1.257) * 1.57, 0, -Math.cos(i * 1.257) * 1.57]))), kit.painted(), kit.verge(240, 3.4, 10, (x, z, y) => kit.item(x, y + 0.02, z, 0.7 + rand() * 0.8)));

    // Sunken things.
    const wreck = bake(box(11, 2.6, 3.6, 0x6a5038, [0, 1, 0]), cone(1.9, 3.4, 4, 0x5d4632, [6.8, 1.2, 0], [0, 0, -1.57], [1, 1, 1]), box(4, 1.6, 3.4, 0x5d4632, [-3.4, 2.8, 0]), cyl(0.16, 0.2, 6.5, 7, 0x4a3828, [1.2, 5, 0], [0, 0, 0.12]), cyl(0.08, 0.1, 4, 6, 0x4a3828, [1, 6, 0], [1.57, 0, 0.1]), ...Array.from({ length: 5 }, (_, i) => box(0.12, 1.2, 3.7, 0x3a2a1e, [-4 + i * 2, 1.4, 0])), box(1.6, 1.2, 0.1, 0x120c08, [2.4, 1.2, 1.8]));
    for (const m of kit.landmarks(wreck, kit.painted(), 62, -hw - 10, { offset: 20, ry: 0.35, sway: 0.2 })) { m.rotation.z = 0.16; m.rotation.x = 0.14; }
    kit.landmarks(bake(ring(2.3, 0.35, 0xd9cfae, [0, 2.2, 0], [0, 0, 0], Math.PI), cyl(0.45, 0.55, 2.4, 9, 0xd9cfae, [2.3, 1.1, 0]), cyl(0.45, 0.55, 2.4, 9, 0xd9cfae, [-2.3, 1.1, 0]), cyl(0.5, 0.6, 3.6, 9, 0xc8bd9a, [4.4, 1.7, -0.6]), cyl(0.5, 0.5, 2.6, 9, 0xc8bd9a, [-4.6, 0.4, 0.4], [0, 0, 1.3])), kit.painted(), 44, -hw - 6, { offset: 40 });
    const dome = kit.landmarks(bake(cyl(3, 3.4, 0.8, 14, 0x37505a, [0, 0.4, 0]), ...Array.from({ length: 6 }, (_, i) => ring(2.9, 0.09, 0x8fa8b0, [0, 0.7, 0], [0, i * 0.524, 0], Math.PI)), box(1.4, 1.4, 1.2, 0xd08a2c, [0, 1.3, 3])), kit.painted({ metalness: 0.4 }), 58, -hw - 13, { offset: 50 });
    for (const d of dome) d.add(new Mesh(ball(2.7, 2, 0xffffff, [0, 0.7, 0]), kit.std(0x4ae0e8, { transparent: true, opacity: 0.28, emissive: 0x2ab0c0, emissiveIntensity: 0.6, depthWrite: false })));

    // A school of fish that crosses again and again.
    for (const [i, c] of [0xffb53a, 0x7fe0ff, 0xff7a8a].entries()) {
      const school = kit.scatter(bake(ball(0.16, 0, c, [0, 0, 0], [1.7, 1, 0.5]), cone(0.12, 0.2, 4, c, [-0.32, 0, 0], [0, 0, -1.57], [1, 1, 0.4])), kit.painted(), Array.from({ length: kit.count(26) }, () => ({ p: new Vector3(rand() * 6, rand() * 2.2, rand() * 3), s: new Vector3(1, 1, 1).multiplyScalar(0.8 + rand() * 0.6) })), false);
      const span = level.length + 60;
      kit.moving.push((t) => { school.position.set(((t * (1.6 + i * 0.4) + i * 40) % span) - 30, 3 + i * 1.4 + Math.sin(t * 0.9 + i) * 0.5, -hw - 4 - i * 3); });
    }
    // Light from the surface.
    const beam = new MeshBasicMaterial({ color: 0xa8f4ff, transparent: true, opacity: 0.05, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, fog: false });
    for (let x = -10; x < level.length + 20; x += 7) { const m = new Mesh(new PlaneGeometry(1.4 + rand() * 2.4, 26), beam); m.position.set(x + rand() * 4, 9, -hw - 3 - rand() * 12); m.rotation.z = 0.3; kit.scene.add(m); }
    kit.moving.push((t) => { beam.opacity = 0.05 + Math.sin(t * 0.8) * 0.015; });

    const rust = surfaces.material(0x9a6a4c, { kind: 'metal', scale: 1.2, space: 'local', worn: true });
    return {
      crate: dress.crate(surfaces.material(0x5c7a6c, { kind: 'metal', scale: 0.7, space: 'local' }), rust),
      ruin: dress.slab(surfaces.material(0xa8b09a, { kind: 'stone', scale: 0.35, space: 'world', moss: 0.6, mossKind: 'sand', mossColor: 0x5fa08a }), surfaces.material(0x6fae96, { kind: 'sand', scale: 0.6, space: 'world' })),
      log: dress.roll(rust),
    };
  },
};
export default ocean;
