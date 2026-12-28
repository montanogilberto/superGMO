import { Mesh } from 'three';
import { floater, giant, gunTurret, hound, solid, target } from '../game/actors';
import { humanoid } from '../game/models';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, rock } from '../game/shapes';
import type { WorldModule } from '../game/worldModule';

const pine = bake(cyl(0.13, 0.2, 1.2, 7, 0x4a3526, [0, 0.6, 0]), ...[0, 1, 2, 3].flatMap((i) => [cone(1.25 - i * 0.27, 1.35, 9, 0x27483f, [0, 1.5 + i * 0.85, 0]), cone(1.05 - i * 0.24, 0.75, 9, 0xf0f6fb, [0, 1.84 + i * 0.85, 0])]));
const crystal = bake(...[0, 1, 2, 3, 4].map((i) => cone(0.22 - (i % 3) * 0.04, 1.6 - i * 0.22, 5, i % 2 ? 0xa8e0f8 : 0xd4f2ff, [Math.cos(i * 1.3) * 0.25 * Math.min(1, i), 0.7 - i * 0.1, Math.sin(i * 1.3) * 0.25 * Math.min(1, i)], [Math.sin(i * 1.3) * 0.35, 0, -Math.cos(i * 1.3) * 0.35])));

const snow: WorldModule = {
  textures: ['snow', 'stone', 'metal', 'wood', 'bark'],
  light: {
    // Polar night with northern lights.
    sun: { height: 34, side: -42, color: 0xbcd6ff, strength: 0.8 }, haze: 0x7f9cc0, haziness: 1, warmth: [0.1, 0.2, 0.25],
    sky: { type: 'painted', top: 0x0c1c42, middle: 0x7fa2c8, bottom: 0x8fa9c4, disc: { color: 0xf4fbff, size: 2 }, stars: 0.9, nebula: 0x1d8a68 }, fill: { above: 0xc4dcff, below: 0xa8bdd8, strength: 1.25 }, bounce: 0xa9bdd2,
  },
  weather: { count: 1300, color: 0xffffff, size: 0.075, velocity: [-1.3, -1.7, 0.3], sway: 0.7, opacity: 0.85 },
  music: {
    bpm: 100, root: 45, scale: [0, 2, 3, 5, 7, 9, 10],
    bass: '0.......4.......', lead: 'b.9.7...9.7.4...7.4.2...4.......', pad: [[0, 2, 4], [3, 5, 7], [5, 7, 9], [4, 6, 8]],
    kick: 'x.......x..x....', snare: '........x.......', hat: 'x...x.x.x...x.x.', voice: { bass: 'sine', lead: 'sine', pad: 'triangle', bright: 5000, ring: 0.9 },
  },
  hazards: {
    deepsnow: { ground: 'liquid', dark: 0xc2d8ee, bright: 0xffffff, opacity: 0.95 },
    blizzard: { ground: 'flow', dark: 0xd4e8ff, bright: 0xffffff, opacity: 0.55 },
  },
  strike: 0x9fe4ff,
  enemies: {
    wolf: () => hound({ y: 0.62, long: 1, wide: 0.17, leg: 0xaab6c4, body: bake(ball(0.34, 1, 0xd8e0ea, [0.2, 0.03, 0], [1.3, 0.95, 0.8]), ball(0.28, 1, 0xb6c2d0, [-0.3, 0, 0], [1.4, 0.85, 0.75]), cone(0.13, 0.6, 6, 0xeef4fa, [-0.82, 0.18, 0], [0, 0, 1.1])), head: bake(ball(0.23, 1, 0xd8e0ea), box(0.32, 0.13, 0.17, 0xeef4fa, [0.26, -0.06, 0]), ball(0.05, 0, 0x101418, [0.44, -0.02, 0]), cone(0.07, 0.2, 4, 0x8c99a8, [-0.06, 0.24, 0.11]), cone(0.07, 0.2, 4, 0x8c99a8, [-0.06, 0.24, -0.11]), box(0.04, 0.05, 0.26, 0x4ae0ff, [0.18, 0.06, 0])) }),
    trooper: () => humanoid({ suit: 0xdfe7ef, vest: 0x8fa3b8, skin: 0xd8b498, accent: 0x36b8ff, gun: true, bulk: 1.08, dress: ({ head, torso }) => { solid(head, bake(ball(0.27, 1, 0xf4f8fc, [-0.05, 0.03, 0], [0.95, 1, 1.05]), box(0.1, 0.12, 0.3, 0x18384c, [0.2, 0.02, 0]))); solid(torso, bake(box(0.3, 0.5, 0.46, 0x5d7288, [-0.4, 0.34, 0]))); } }),
    frostbot: () => floater({ body: bake(ball(0.4, 0, 0xd9f0fc), ball(0.42, 0, 0x7fb8d8, [0, 0, 0], [1.1, 0.35, 1.1]), ...[0, 1, 2, 3].map((i) => cone(0.09, 0.5, 5, 0xa8e0f8, [Math.cos(i * 1.57) * 0.36, -0.34, Math.sin(i * 1.57) * 0.36], [Math.PI, 0, 0]))), finish: { metal: 0.2, rough: 0.25 }, glow: { geo: ball(0.14, 1, 0xffffff, [0.36, 0.02, 0]), color: 0x40c8ff }, spin: [[0, 0.5, 0, 1.1]] }),
    icecannon: () => gunTurret({ y: 1.1, muzzle: 1.25, color: 0x50d0ff, base: bake(...[0, 1, 2, 3, 4, 5].map((i) => rock(0.36, 0xdcecf8, [Math.cos(i * 1.05) * 0.55, 0.2, Math.sin(i * 1.05) * 0.55])), cyl(0.3, 0.42, 0.9, 8, 0x7e93a8, [0, 0.5, 0])), head: bake(ball(0.45, 1, 0x93abc2), cyl(0.18, 0.27, 1.1, 8, 0x5b7088, [0.7, 0, 0], [0, 0, -1.57]), ring8(0x9fe4ff)), finish: { metal: 0.3, rough: 0.4 } }),
    antenna: () => target({ y: 3.35, color: 0x48e0ff, bob: 0.08, spin: 1, frame: bake(cyl(1, 1.4, 0.5, 6, 0x8296aa, [0, 0.25, 0]), ...[0, 1, 2].flatMap((i) => [box(0.12, 3.4, 0.12, 0xd0543a, [Math.cos(i * 2.09) * 0.5, 1.8, Math.sin(i * 2.09) * 0.5], [-Math.sin(i * 2.09) * 0.2, 0, Math.cos(i * 2.09) * 0.2]), box(0.9 - i * 0.2, 0.08, 0.9 - i * 0.2, 0xe8eef4, [0, 1 + i * 0.75, 0])]), ball(0.5, 0, 0xeef5fb, [0.9, 0.6, 0.5])), core: bake(ball(0.42, 1, 0xffffff), box(0.08, 1.5, 0.08, 0xffffff), box(1.5, 0.08, 0.08, 0xffffff), box(0.08, 0.08, 1.5, 0xffffff)) }),
    yeti: () => giant({ shoulder: [0.15, 3.5, 1.45], hip: [-0.1, 1.5, 0.62], neck: [0.65, 3.75], core: { x: 1.02, y: 2.5, r: 0.34, color: 0x3cd0ff }, eyes: { x: 0.52, y: 0.1, z: 0.2, size: 0.13 },
      torso: bake(ball(1.4, 1, 0xe6eef6, [0, 2.7, 0], [0.95, 1.05, 1.15]), ball(0.95, 1, 0xc2d2e2, [0.35, 2.2, 0], [0.9, 1.1, 1]), ...Array.from({ length: 9 }, (_, i) => cone(0.3, 1, 5, i % 2 ? 0xffffff : 0xd6e2ee, [-0.8, 2 + (i % 3) * 0.75, (Math.floor(i / 3) - 1) * 0.75], [0, 0, 1.9])), ...[-1, 0, 1].map((z) => cone(0.18, 0.9, 5, 0x9adcf8, [-0.7, 3.9, z * 0.6], [0, 0, 0.6]))),
      head: bake(ball(0.62, 1, 0xf0f6fb), box(0.3, 0.45, 0.7, 0x6d8aa6, [0.42, -0.08, 0]), cone(0.16, 0.8, 6, 0x4e6074, [0, 0.62, 0.42], [0.5, 0, 0]), cone(0.16, 0.8, 6, 0x4e6074, [0, 0.62, -0.42], [-0.5, 0, 0]), cone(0.06, 0.26, 4, 0xffffff, [0.6, -0.36, 0.16]), cone(0.06, 0.26, 4, 0xffffff, [0.6, -0.36, -0.16])),
      arm: bake(ball(0.62, 1, 0xf0f6fb), cyl(0.42, 0.5, 1.7, 8, 0xdde7f0, [0, -1, 0]), cyl(0.52, 0.58, 1.1, 8, 0xf4f9fd, [0.08, -2.1, 0]), ball(0.52, 1, 0x7f9ab4, [0.12, -2.85, 0]), ...[-1, 0, 1].map((z) => cone(0.09, 0.42, 4, 0x33465a, [0.4, -3.15, z * 0.24], [0, 0, 2.6]))),
      leg: bake(cyl(0.48, 0.56, 1.5, 8, 0xdde7f0, [0, -0.7, 0]), box(1, 0.32, 0.8, 0x7f9ab4, [0.2, -1.34, 0])) }),
  },
  build(kit) {
    const { rand, surfaces, hw } = kit;
    kit.ground({ path: { kind: 'snow', color: 0xb4c8de, scale: 0.24 }, side: { kind: 'snow', color: 0xe6eff8, scale: 0.15 }, far: 0xcddceb, width: 4.6, wind: 1.6, wet: 0.35 }, { height: (x, z, out) => Math.sin(x * 0.22 + z * 0.4) * 0.5 * Math.min(1, out / 5) + (z < 0 ? out * 0.12 : -out * 0.05) });
    const pines = kit.behind(170, (x, z, y) => kit.item(x, y - 0.15, z, 0.9 + rand() * 1.1, 0.85 + rand() * 0.25, 0.06), { from: 2.2 });
    for (const { p } of pines) kit.contact.add(p.x, p.z, 0.4, 0.4, true, 1.6, 0.5);
    kit.scatter(pine, kit.painted(), pines);
    const ice = kit.painted({ roughness: 0.15, metalness: 0.05, emissive: 0x2a6a90, emissiveIntensity: 0.35 });
    kit.scatter(crystal, ice, kit.behind(44, (x, z, y) => kit.item(x, y - 0.1, z, 0.8 + rand() * 1.5), { from: 1.2, depth: 9 }).concat(kit.front(18, (x, z, y) => kit.item(x, y - 0.05, z, 0.35 + rand() * 0.25))));
    const rocks = kit.verge(56, hw + 0.8, hw + 6, (x, z, y) => kit.item(x, y, z, 0.3 + rand() * (z > 0 ? 0.35 : 0.85)));
    for (const { p, s } of rocks) kit.contact.add(p.x, p.z, s.x * 0.7, s.x * 0.7, true, 0.6, 0.6);
    kit.scatter(rock(1, 0xffffff), surfaces.material(0x76859a, { kind: 'stone', scale: 0.45, space: 'world', moss: 1, mossKind: 'snow', mossColor: 0xf2f8fd }), rocks);
    kit.strewn(rock(0.12, 0xffffff), kit.std(0xe8f2fb), kit.verge(500, 3.4, 10, (x, z, y) => kit.item(x, y + 0.02, z, 0.5 + rand() * 1.4)));

    // Research station.
    const lamps = kit.glowing(0xffc46a, 1.8);
    const hut = bake(box(6, 2.4, 3.4, 0xb8452f, [0, 1.9, 0]), box(6.4, 0.3, 3.9, 0xf2f8fd, [0, 3.2, 0]), ...[-2.4, 2.4].flatMap((x) => [box(0.25, 1, 0.25, 0x4c5866, [x, 0.4, 1.3]), box(0.25, 1, 0.25, 0x4c5866, [x, 0.4, -1.3])]), box(1, 1.7, 0.1, 0x39424e, [1.8, 1.6, 1.74]), cyl(0.05, 0.05, 2.6, 5, 0x39424e, [-2.4, 4.5, 0]));
    for (const m of kit.landmarks(hut, kit.painted(), 42, -hw - 6, { offset: 12, sway: 0.25 })) { const w = new Mesh(bake(box(1, 0.7, 0.1, 0xffffff, [-1.8, 2.1, 1.74]), box(1, 0.7, 0.1, 0xffffff, [-0.2, 2.1, 1.74])), lamps); m.add(w); }
    const domes = kit.landmarks(bake(ball(2, 2, 0xe8f0f8, [0, 1.6, 0]), cyl(1.6, 1.8, 1, 12, 0x73859a, [0, 0.4, 0])), kit.painted({ roughness: 0.5 }), 50, -hw - 9, { offset: 32 });
    for (const d of domes) kit.contact.add(d.position.x, d.position.z, 1.8, 1.8, true, 1, 0.6);
    kit.mountains(0x9fb8d6, { sides: 4, min: 24, more: 26, shade: 0.12 });

    const top = surfaces.material(0xf0f7fd, { kind: 'snow', scale: 0.5, space: 'world' });
    const capped = (dressIt: ReturnType<typeof dress.crate>): ReturnType<typeof dress.crate> => (b, add) => { dressIt(b, add); add(box(b.w - 0.1, 0.07, b.d - 0.1, 0xffffff), top, 0, b.h, 0); };
    return {
      crate: capped(dress.crate(surfaces.material(0x8a6a48, { kind: 'wood', scale: 0.8, space: 'local' }), surfaces.material(0x5a7088, { kind: 'metal', scale: 1.2, space: 'local', worn: true }))),
      ruin: dress.slab(kit.std(0xa9d8ee, { roughness: 0.2, emissive: 0x2a6a90, emissiveIntensity: 0.25 }), top, 0.24),
      log: capped(dress.roll(surfaces.material(0x6a5240, { kind: 'bark', scale: 0.6, space: 'local', moss: 0.9, mossKind: 'snow', mossColor: 0xf2f8fd, cutEnds: true }))),
    };
  },
};
/** Frosted collar of the cannon. */
function ring8(color: number) { return cyl(0.32, 0.32, 0.16, 8, color, [1.05, 0, 0], [0, 0, 1.57]); }
export default snow;
