import { Group, Mesh } from 'three';
import { actor, barrel, floater, giant, gunTurret, joint, solid, target } from '../game/actors';
import { dress } from '../game/scenery';
import { ball, bake, box, cone, cyl, ring } from '../game/shapes';
import type { Actor } from '../game/models';
import type { WorldModule } from '../game/worldModule';

const STEEL = { metal: 0.55, rough: 0.45 };
/** Worker robot on two legs. */
function robot(o: { body: number; band: number; eye: number; tool: ReturnType<typeof bake>; height?: number }): Actor {
  return actor((body) => {
    const trunk = joint(body, 0, 0.72);
    solid(trunk, bake(barrel(0.33, 0.66, o.body, o.band, 0.33), box(0.28, 0.24, 0.42, 0x3a4048, [0.02, 0.84, 0]), cyl(0.03, 0.03, 0.26, 5, 0x3a4048, [-0.05, 1.05, 0.12])), 0, 0, 0, STEEL);
    const eye = solid(trunk, box(0.06, 0.1, 0.32, 0xffffff), 0.17, 0.86, 0, { glow: 2, color: o.eye });
    const legs = [-1, 1].map((z) => { const g = joint(body, 0, 0.75, z * 0.2); solid(g, bake(cyl(0.07, 0.07, 0.62, 6, 0x4b525c, [0, -0.33, 0]), box(0.36, 0.13, 0.22, o.body, [0.05, -0.68, 0])), 0, 0, 0, STEEL); return g; });
    const arms = [-1, 1].map((z) => { const g = joint(trunk, 0, 0.55, z * 0.42); solid(g, z > 0 ? bake(cyl(0.07, 0.07, 0.5, 6, 0x4b525c, [0, -0.25, 0]), o.tool) : bake(cyl(0.07, 0.07, 0.5, 6, 0x4b525c, [0, -0.25, 0]), ball(0.12, 0, o.band, [0, -0.55, 0])), 0, 0, 0, STEEL); return g; });
    return (p, m) => {
      legs.forEach((l, i) => { l.rotation.z = (i ? 1 : -1) * m.walk * 0.7; });
      arms[0]!.rotation.z = -m.walk * 0.5; arms[1]!.rotation.z = 1.2 + m.windup * 1.2 - m.strike * 0.5;
      trunk.rotation.z = m.windup * 0.12; eye.scale.y = 1 + m.windup + (Math.sin(p.time * 1.7) > 0.98 ? -0.8 : 0);
    };
  }, { pace: 13 });
}
const gear = (r: number, c: number) => bake(cyl(r, r, 0.3, 18, c, [0, 0, 0], [Math.PI / 2, 0, 0]), ...Array.from({ length: 12 }, (_, i) => box(r * 0.24, r * 0.26, 0.3, c, [Math.cos(i * 0.5236) * r * 1.08, Math.sin(i * 0.5236) * r * 1.08, 0], [0, 0, i * 0.5236])), cyl(r * 0.3, r * 0.3, 0.4, 10, 0x2b3036, [0, 0, 0], [Math.PI / 2, 0, 0]));

const factory: WorldModule = {
  textures: ['metal', 'asphalt', 'stone'],
  light: {
    sun: { height: 62, side: 25, color: 0xffe2b8, strength: 0.8 }, haze: 0x39424c, haziness: 0.75, warmth: [0.5, 0.25, 0.05],
    sky: { type: 'painted', top: 0x14181d, middle: 0x3d4752, bottom: 0x22272d }, fill: { above: 0xc2d4e4, below: 0x8a6a48, strength: 1.35 }, bounce: 0x4a4640,
  },
  weather: { count: 200, color: 0xffb24a, size: 0.045, velocity: [0.2, -1.6, 0], sway: 0.4, opacity: 0.9, light: true },
  music: {
    bpm: 132, root: 36, scale: [0, 2, 3, 5, 7, 8, 11],
    bass: '0.0.7.0.0.0.5.4.', lead: '7777....9.8.7...4444....6.5.4...', pad: [[0, 4], [0, 4], [3, 5], [4, 6]],
    kick: 'x...x...x...x.x.', snare: '..x...x...x...xx', hat: 'xxxxxxxxxxxxxxxx', voice: { bass: 'square', lead: 'square', pad: 'sawtooth', bright: 2100, ring: 0.09 },
  },
  hazards: {
    acid: { ground: 'liquid', dark: 0x1f5a10, bright: 0xc8ff3a, glow: 0.9 },
    conveyor: { ground: 'flow', dark: 0x23272c, bright: 0xf2b01e },
    press: { ground: 'plate', rise: 'press', dark: 0x5c6670, bright: 0xf2b01e },
  },
  strike: 0xffc040,
  enemies: {
    welder: () => robot({ body: 0xc8682a, band: 0x2e343a, eye: 0x40d8ff, tool: bake(cone(0.09, 0.34, 6, 0xbfe8ff, [0, -0.72, 0], [Math.PI, 0, 0]), cyl(0.12, 0.09, 0.16, 8, 0x2e343a, [0, -0.52, 0])) }),
    riveter: () => robot({ body: 0x5f7488, band: 0xe0a820, eye: 0xff4a30, tool: bake(box(0.2, 0.5, 0.2, 0x2e343a, [0, -0.66, 0]), cyl(0.05, 0.05, 0.5, 8, 0x16191c, [0, -1, 0])) }),
    hoverbot: () => floater({ finish: STEEL, body: bake(cyl(0.5, 0.36, 0.3, 10, 0x79858f, [0, 0, 0]), cyl(0.3, 0.46, 0.2, 10, 0xe0a820, [0, 0.24, 0]), box(0.5, 0.08, 0.08, 0x2e343a, [0.4, -0.16, 0.2]), box(0.5, 0.08, 0.08, 0x2e343a, [0.4, -0.16, -0.2])), glow: { geo: bake(cyl(0.3, 0.14, 0.16, 10, 0xffffff, [0, -0.24, 0]), box(0.06, 0.1, 0.4, 0xffffff, [0.46, 0.04, 0])), color: 0x40d8ff } }),
    gantry: () => gunTurret({ y: 1.25, muzzle: 0.95, color: 0xffa020, finish: STEEL, base: bake(box(1.3, 0.3, 1.3, 0x3a4149, [0, 0.15, 0]), box(0.18, 1.2, 0.18, 0xe0a820, [0, 0.8, 0.5]), box(0.18, 1.2, 0.18, 0xe0a820, [0, 0.8, -0.5]), box(0.5, 0.12, 1.36, 0x2b3036, [0, 0.31, 0])), head: bake(cyl(0.38, 0.38, 0.8, 10, 0x79858f, [0, 0, 0], [1.57, 0, 0]), ...[0, 1, 2].map((i) => cyl(0.06, 0.06, 0.8, 6, 0x22262b, [0.55, Math.cos(i * 2.09) * 0.12, Math.sin(i * 2.09) * 0.12], [0, 0, 1.57])), box(0.4, 0.3, 0.3, 0xe0a820, [-0.4, 0.1, 0])) }),
    roller: () => actor((body) => {
      const b = joint(body, 0, 0.6);
      const wheel = solid(b, bake(cyl(0.58, 0.58, 0.42, 14, 0x3f464e, [0, 0, 0], [1.57, 0, 0]), ...Array.from({ length: 8 }, (_, i) => cone(0.1, 0.24, 4, 0xe0a820, [Math.cos(i * 0.785) * 0.64, Math.sin(i * 0.785) * 0.64, 0], [0, 0, i * 0.785 - 1.57]))), 0, 0, 0, STEEL);
      solid(b, bake(cyl(0.3, 0.3, 0.6, 10, 0xc8682a, [0, 0, 0], [1.57, 0, 0])), 0, 0, 0, STEEL);
      const eye = solid(b, bake(cyl(0.13, 0.13, 0.64, 8, 0xffffff, [0, 0, 0], [1.57, 0, 0])), 0, 0, 0, { glow: 2, color: 0xff3a20 });
      let turn = 0; let last = 0;
      return (p, m) => { const dt = Math.min(0.1, p.time - last); last = p.time; turn -= dt * ((p.moving ? 8 : 0) + m.windup * 22 + m.strike * 26); wheel.rotation.z = turn; eye.scale.setScalar(1 + m.windup * 0.5); b.position.x = -m.windup * 0.2; };
    }),
    assembler: () => target({ y: 1.7, color: 0x40d8ff, spin: 1.6, frame: bake(cyl(1.35, 1.5, 0.45, 12, 0x3a4149, [0, 0.22, 0]), cyl(1.3, 1.3, 0.35, 12, 0x3a4149, [0, 3, 0]), ...[0, 1, 2, 3].map((i) => box(0.2, 2.5, 0.2, 0xe0a820, [Math.cos(i * 1.57 + 0.78) * 1.1, 1.65, Math.sin(i * 1.57 + 0.78) * 1.1])), cyl(0.2, 0.3, 0.7, 8, 0x79858f, [0.5, 3.4, 0]), cyl(0.14, 0.2, 1, 8, 0x79858f, [-0.4, 3.5, 0.2])), core: bake(box(0.8, 0.8, 0.8, 0xffffff, [0, 0, 0], [0.6, 0, 0.6]), ring(0.85, 0.07, 0xffffff, [0, 0, 0], [1.57, 0, 0])) }),
    forgemaster: () => giant({ finish: STEEL, shoulder: [0, 3.9, 1.7], hip: [-0.1, 1.7, 0.8], neck: [0.35, 4.5], core: { x: 1.12, y: 2.9, r: 0.55, color: 0xff7a1f }, eyes: { x: 0.44, y: 0.04, z: 0.2, size: 0.14 },
      torso: bake(cyl(1.35, 1.1, 2.2, 10, 0x5a646e, [0, 3, 0]), cyl(1.42, 1.42, 0.28, 10, 0xe0a820, [0, 3.95, 0]), cyl(1.2, 1.2, 0.22, 10, 0xe0a820, [0, 2.05, 0]), box(0.5, 1.3, 1.3, 0x23282e, [0.95, 2.9, 0]), cyl(0.24, 0.3, 1.7, 8, 0x3a4149, [-0.9, 4.6, 0.6]), cyl(0.24, 0.3, 2.1, 8, 0x3a4149, [-0.9, 4.8, -0.6]), cyl(0.7, 0.9, 0.5, 8, 0x3a4149, [0, 1.75, 0])),
      head: bake(box(0.8, 0.62, 0.86, 0x79858f), box(0.3, 0.2, 1, 0xe0a820, [0.2, 0.38, 0]), box(0.3, 0.24, 0.6, 0x23282e, [0.36, -0.3, 0])),
      arm: bake(ball(0.62, 1, 0xe0a820), cyl(0.28, 0.32, 1.5, 8, 0x4b525c, [0, -0.95, 0]), cyl(0.42, 0.48, 1, 8, 0x5a646e, [0.05, -2, 0]), box(1.1, 1.1, 1, 0x3a4149, [0.1, -2.9, 0]), box(1.2, 0.2, 1.1, 0xe0a820, [0.1, -2.6, 0])),
      leg: bake(cyl(0.34, 0.4, 1.5, 8, 0x4b525c, [0, -0.75, 0]), box(1.2, 0.4, 0.85, 0xe0a820, [0.2, -1.5, 0])) }),
  },
  build(kit) {
    const { rand, surfaces, hw, level } = kit;
    kit.ground({ path: { kind: 'metal', color: 0x6b747d, scale: 0.22 }, side: { kind: 'metal', color: 0x474f58, scale: 0.13 }, far: 0x2c3239, width: 5.8, wind: 0, ragged: 0.03, wet: 0.35 }, { height: () => 0 });
    const paint = kit.painted({ metalness: 0.4, roughness: 0.55 });
    const n = (every: number) => Math.ceil((level.length + 50) / every);
    // Yellow and black edge of the walkway.
    kit.scatter(bake(...Array.from({ length: 6 }, (_, i) => box(0.36, 0.02, 0.34, i % 2 ? 0x1a1c1f : 0xe8ac1c, [i * 0.36 - 0.9, 0, 0], [0, 0, 0]))), kit.painted(), [-1, 1].flatMap((s) => Array.from({ length: n(2.16) }, (_, i) => ({ ...kit.item(-22 + i * 2.16, 0.008, s * (hw + 0.3), 1), ry: 0 }))), false);
    // Hall: panels, beams, windows to the furnaces.
    const wall = bake(box(11.9, 13, 0.6, 0x525c66, [0, 6.5, 0]), box(0.8, 13, 1.2, 0x39414a, [-5.8, 6.5, 0.4]), box(12, 0.7, 1, 0xc08a20, [0, 5, 0.5]), box(12, 0.4, 0.8, 0x39414a, [0, 9.6, 0.4]), ...[-3.2, 0, 3.2].map((x) => box(2.5, 1.7, 0.12, 0x20262c, [x, 7.4, 0.33])), ...[0, 1, 2].map((i) => cyl(0.24, 0.24, 12, 8, [0x9a4a2c, 0x5c7c8c, 0x7c858d][i]!, [0, 3 - i * 0.62, 0.85], [0, 0, 1.57])));
    const panels = kit.across(Array.from({ length: n(12) }, (_, i) => ({ ...kit.item(-20 + i * 12, 0, -hw - 15, 1), ry: 0 })));
    kit.scatter(wall, paint, panels);
    const windows = kit.glowing(0xff9a40, 1.2);
    kit.scatter(bake(...[-3.2, 0, 3.2].map((x) => box(2.1, 1.3, 0.06, 0xffffff, [x, 7.4, 0.42]))), windows, panels, false);
    // Machines.
    const tanks = kit.landmarks(bake(cyl(1.5, 1.5, 4.4, 14, 0x7c8a96, [0, 2.6, 0]), ball(1.5, 2, 0x7c8a96, [0, 4.8, 0], [1, 0.4, 1]), cyl(1.56, 1.56, 0.3, 14, 0xc08a20, [0, 3.6, 0]), cyl(0.2, 0.2, 4, 8, 0x9a4a2c, [1.4, 1.6, 0.8]), box(3.2, 0.5, 3.2, 0x39414a, [0, 0.25, 0]), box(0.9, 0.7, 0.2, 0xe8ecef, [0, 2.2, 1.5])), paint, 27, -hw - 6, { offset: 5, sway: 0.2 });
    const furnaces = kit.landmarks(bake(box(5, 4, 3.4, 0x4a4440, [0, 2, 0]), box(5.4, 0.5, 3.8, 0x39414a, [0, 4.1, 0]), cyl(0.8, 1.1, 5, 10, 0x39414a, [1.2, 6.4, 0]), ...[-2, 2].map((x) => box(0.4, 4, 0.3, 0xc08a20, [x, 2, 1.8]))), paint, 27, -hw - 7, { offset: 18, sway: 0.05 });
    const fire = kit.glowing(0xff6a1a, 1.8);
    for (const f of furnaces) f.add(new Mesh(bake(box(2.6, 1.7, 0.1, 0xffffff, [0, 1.4, 1.72])), fire));
    kit.moving.push((t) => { fire.emissiveIntensity = 1.7 + Math.sin(t * 7) * 0.25 + Math.sin(t * 17) * 0.12; windows.emissiveIntensity = 1.1 + Math.sin(t * 2.3) * 0.12; });
    for (const m of [...tanks, ...furnaces]) kit.contact.add(m.position.x, m.position.z, 2, 1.7, false, 1, 0.8);
    for (let x = 0; x < level.length + 10; x += 13) {
      const pair = new Group(); pair.position.set(x + rand() * 3, 4.4 + rand() * 1.4, -hw - 13.4);
      const a = new Mesh(gear(1.5, 0x9a7a3a), paint); const b = new Mesh(gear(0.9, 0x7c858d), paint); b.position.set(2.55, 0.7, 0);
      pair.add(a, b); kit.scene.add(pair);
      kit.moving.push((t) => { a.rotation.z = t * 0.6; b.rotation.z = -t; });
    }
    // Assembly line passing behind the fight.
    kit.scatter(bake(box(4, 0.5, 1.5, 0x39414a, [0, 0.65, 0]), box(4, 0.06, 1.3, 0x16191c, [0, 0.93, 0]), box(0.2, 0.6, 1.3, 0xc08a20, [-1.6, 0.3, 0])), paint, Array.from({ length: n(4) }, (_, i) => ({ ...kit.item(-20 + i * 4, 0, -hw - 2.6, 1), ry: 0 })));
    const cargo = Array.from({ length: n(5) }, (_, i) => i);
    const boxes = kit.scatter(bake(box(1, 0.8, 0.9, 0xa8743c, [0, 1.36, 0]), box(1.04, 0.12, 0.94, 0x5a646e, [0, 1.36, 0])), paint, cargo.map((i) => ({ ...kit.item(i * 5, 0, -hw - 2.6, 1), ry: 0 })));
    kit.moving.push((t) => { boxes.position.x = -20 + ((t * 1.1) % 5); });
    kit.scatter(bake(barrel(0.34, 0.95, 0x3f6a8a, 0xd8dde2, 0.48)), paint, kit.verge(60, hw + 0.9, hw + 4.4, (x, z, y) => kit.item(x, y, z > 0 ? z : z - 2.6, z > 0 ? 0.75 : 1, 0.8 + rand() * 0.4)));
    kit.strewn(bake(cyl(0.06, 0.06, 0.05, 6, 0xb0b8c0), cyl(0.03, 0.03, 0.14, 6, 0xb0b8c0, [0.12, 0, 0.05], [1.57, 0.4, 0])), paint, kit.verge(300, 4, 9, (x, z) => kit.item(x, 0.03, z, 0.7 + rand() * 0.9)));
    // Hanging lamps.
    const lamps = Array.from({ length: n(9) }, (_, i) => kit.item(-16 + i * 9, 8.6, -hw - 4, 1));
    kit.scatter(bake(cone(0.6, 0.5, 10, 0x2b3036), cyl(0.03, 0.03, 6, 4, 0x2b3036, [0, 3, 0])), paint, lamps, false);
    kit.scatter(ball(0.26, 1, 0xffffff, [0, -0.2, 0]), kit.glowing(0xffe0a0, 2), lamps, false);

    const yellow = surfaces.material(0xd8a020, { kind: 'metal', scale: 1.2, space: 'local', worn: true });
    return {
      crate: dress.crate(surfaces.material(0x55708a, { kind: 'metal', scale: 0.7, space: 'local' }), yellow),
      ruin: dress.slab(surfaces.material(0x7b858f, { kind: 'metal', scale: 0.5, space: 'world' }), yellow, 0.2),
      log: dress.roll(surfaces.material(0xa8552e, { kind: 'metal', scale: 0.6, space: 'local' })),
    };
  },
};
export default factory;
