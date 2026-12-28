import { Group, Mesh, MeshStandardMaterial, type BufferGeometry, type Object3D } from 'three';
import { disposeTree, flasher, softFlasher, type Actor, type Pose } from './models';
import { ball, bake, box, cyl } from './shapes';

/** Eased values that every animation needs. */
export interface Motion {
  /** Swings between -1 and 1 while walking, 0 when standing. */
  walk: number;
  /** 0..1: getting ready to attack. */
  windup: number;
  /** 0..1: striking. */
  strike: number;
}
export interface Finish { glow?: number; color?: number; metal?: number; rough?: number }

/** Adds a mesh made of painted pieces (`bake`). `glow`: shines in its `color`. */
export function solid(parent: Object3D, geo: BufferGeometry, x = 0, y = 0, z = 0, { glow = 0, color = 0xffffff, metal = 0, rough = 0.8 }: Finish = {}): Mesh<BufferGeometry, MeshStandardMaterial> {
  const m = new Mesh(geo, new MeshStandardMaterial({ color, vertexColors: true, flatShading: true, metalness: metal, roughness: rough, emissive: glow ? color : 0, emissiveIntensity: glow || 1 }));
  m.position.set(x, y, z);
  m.castShadow = glow === 0;
  parent.add(m);
  return m;
}
export function joint(parent: Object3D, x = 0, y = 0, z = 0): Group { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; }

/**
 * A character that faces +X with its feet at y = 0. `build` adds the meshes and returns what to do on every frame.
 * `big`: bosses are hit so often that the normal white flash would never go out.
 */
export function actor(build: (body: Group) => (p: Pose, m: Motion) => void, { big = false, pace = 11 } = {}): Actor {
  const root = new Group();
  const animate = build(joint(root));
  const flash = (big ? softFlasher : flasher)(root);
  const m: Motion = { walk: 0, windup: 0, strike: 0 };
  return {
    root, flash: flash.hit, dispose: () => disposeTree(root),
    animate(p) {
      flash.tick();
      m.walk = p.moving ? Math.sin(p.time * pace) : m.walk * 0.8;
      m.windup += ((p.windup ? 1 : 0) - m.windup) * 0.15;
      m.strike += ((p.attack ? 1 : 0) - m.strike) * 0.35;
      animate(p, m);
    },
  };
}

/** Low creature on many legs: crabs, scorpions, beetles, wolves. */
export function crawler(o: { body: BufferGeometry; y: number; legs: number; leg: number; reach: number; long: number; thick?: number; finish?: Finish; more?: (body: Group) => (p: Pose, m: Motion) => void; pace?: number }): Actor {
  return actor((body) => {
    const trunk = joint(body, 0, o.y);
    solid(trunk, o.body, 0, 0, 0, o.finish);
    const t = o.thick ?? 0.09;
    const legs = [-1, 1].flatMap((side) => Array.from({ length: o.legs }, (_, i) => {
      const g = joint(body, o.legs === 1 ? 0 : (i / (o.legs - 1) - 0.5) * o.long, o.y, side * o.reach * 0.45);
      // Out from the body, then down to the ground.
      const out = o.reach * 0.55;
      solid(g, bake(box(t, t, out, o.leg, [0, 0.06, side * out / 2], [side * -0.25, 0, 0]), box(t * 0.85, o.y + 0.1, t * 0.85, o.leg, [0, -o.y / 2 + 0.05, side * out])));
      return { g, side, i };
    }));
    const more = o.more?.(trunk);
    return (p, m) => {
      legs.forEach(({ g, side, i }) => { const k = p.moving ? Math.sin(p.time * (o.pace ?? 16) + i * 2.1 + (side > 0 ? Math.PI : 0)) : 0; g.rotation.z = k * 0.45; g.rotation.x = side * -Math.max(0, k) * 0.18; });
      trunk.position.y = o.y - m.windup * o.y * 0.25 + Math.abs(m.walk) * 0.04;
      trunk.rotation.z = m.windup * 0.12 - m.strike * 0.18;
      more?.(p, m);
    };
  });
}

/** Runs on four legs under its body. */
export function hound(o: { body: BufferGeometry; head: BufferGeometry; leg: number; y: number; long: number; wide: number; finish?: Finish }): Actor {
  return actor((body) => {
    const trunk = joint(body, 0, o.y);
    solid(trunk, o.body, 0, 0, 0, o.finish);
    const head = joint(trunk, o.long * 0.62, 0.14);
    solid(head, o.head, 0, 0, 0, o.finish);
    const legs = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => { const g = joint(body, x! * o.long * 0.42, o.y, z! * o.wide); solid(g, bake(box(0.13, o.y, 0.12, o.leg, [0, -o.y / 2, 0]), box(0.2, 0.08, 0.14, o.leg, [0.04, 0.04 - o.y, 0]))); return { g, k: x! * z! }; });
    return (p, m) => {
      for (const l of legs) l.g.rotation.z = p.moving ? Math.sin(p.time * 17 + (l.k > 0 ? 0 : Math.PI)) * 0.8 : 0;
      trunk.position.y = o.y + (p.moving ? Math.abs(Math.sin(p.time * 17)) * 0.1 : 0) - m.windup * 0.12;
      trunk.rotation.z = m.strike * 0.35 - m.windup * 0.12;
      head.rotation.z = Math.sin(p.time * 2) * 0.06 - m.windup * 0.3 + m.strike * 0.4;
    };
  }, { pace: 17 });
}

/** Hangs in the air. `spin`: rotors, given as [x, y, z, length]. `wings` flap on both sides. */
export function floater(o: { body: BufferGeometry; y?: number; finish?: Finish; glow?: { geo: BufferGeometry; color: number; strength?: number }; spin?: readonly (readonly [number, number, number, number])[]; wings?: { geo: BufferGeometry; x: number; y: number; z: number; speed: number; reach: number }; more?: (body: Group) => (p: Pose, m: Motion) => void }): Actor {
  return actor((body) => {
    const b = joint(body, 0, o.y ?? 0.4);
    solid(b, o.body, 0, 0, 0, o.finish);
    const lamp = o.glow && solid(b, o.glow.geo, 0, 0, 0, { glow: o.glow.strength ?? 1.8, color: o.glow.color });
    const rotors = (o.spin ?? []).map(([x, y, z, len]) => solid(b, bake(box(len, 0.02, 0.07, 0xb4bec6), box(0.07, 0.02, len, 0xb4bec6)), x, y, z));
    const wings = o.wings ? [-1, 1].map((side) => { const g = joint(b, o.wings!.x, o.wings!.y, side * o.wings!.z); const w = solid(g, side > 0 ? o.wings!.geo : o.wings!.geo.clone(), 0, 0, 0, o.finish); w.scale.z = side; w.material.side = 2; return { g, side }; }) : [];
    const more = o.more?.(b);
    return (p, m) => {
      b.position.y = (o.y ?? 0.4) + Math.sin(p.time * 3) * 0.08;
      b.rotation.z = (p.moving ? -0.15 : 0) + m.windup * 0.25 - m.strike * 0.2;
      rotors.forEach((r, i) => { r.rotation.y = p.time * 34 + i; });
      for (const { g, side } of wings) g.rotation.x = -side * Math.sin(p.time * o.wings!.speed) * o.wings!.reach;
      lamp?.scale.setScalar(1 + m.windup * 0.4 + Math.sin(p.time * 7) * 0.05);
      more?.(p, m);
    };
  });
}

/** Fixed gun: a base, and a head that recoils. */
export function gunTurret(o: { base: BufferGeometry; head: BufferGeometry; y: number; muzzle: number; color: number; finish?: Finish }): Actor {
  return actor((body) => {
    solid(body, o.base, 0, 0, 0, o.finish);
    const head = joint(body, 0, o.y);
    solid(head, o.head, 0, 0, 0, o.finish);
    const lamp = solid(head, ball(0.14, 1, 0xffffff), o.muzzle, 0, 0, { glow: 2, color: o.color });
    return (p, m) => { head.position.x = -m.strike * 0.14; head.rotation.z = Math.sin(p.time * 1.4) * 0.04; lamp.scale.setScalar(0.7 + m.windup * 1.1 + Math.sin(p.time * 6) * 0.06); };
  });
}

/** What a mission asks to destroy: a frame around something that glows and moves. */
export function target(o: { frame: BufferGeometry; core: BufferGeometry; y: number; color: number; spin?: number; bob?: number; finish?: Finish }): Actor {
  return actor((body) => {
    solid(body, o.frame, 0, 0, 0, o.finish ?? { metal: 0.5, rough: 0.5 });
    const core = solid(body, o.core, 0, o.y, 0, { glow: 1.5, color: o.color });
    return (p) => { core.scale.setScalar(1 + Math.sin(p.time * 6) * 0.05); core.rotation.y = p.time * (o.spin ?? 0); core.position.y = o.y + Math.sin(p.time * 2) * (o.bob ?? 0); };
  });
}

/** Two arms, two legs, one glowing core: the common ground of the big walkers. Geometry hangs from the shoulder, the hip and the neck. */
export function giant(o: { torso: BufferGeometry; head: BufferGeometry; arm: BufferGeometry; leg: BufferGeometry; shoulder: readonly [number, number, number]; hip: readonly [number, number, number]; neck: readonly [number, number]; core: { x: number; y: number; r: number; color: number }; eyes?: { x: number; y: number; z: number; size: number }; finish?: Finish; more?: (body: Group) => (p: Pose, m: Motion) => void }): Actor {
  return actor((body) => {
    solid(body, o.torso, 0, 0, 0, o.finish);
    const core = solid(body, ball(o.core.r, 1, 0xffffff), o.core.x, o.core.y, 0, { glow: 2, color: o.core.color });
    const head = joint(body, ...o.neck);
    solid(head, o.head, 0, 0, 0, o.finish);
    if (o.eyes) { const e = o.eyes; solid(head, bake(box(0.1, e.size, e.size * 1.6, 0xffffff, [e.x, e.y, e.z]), box(0.1, e.size, e.size * 1.6, 0xffffff, [e.x, e.y, -e.z])), 0, 0, 0, { glow: 2, color: o.core.color }); }
    const pair = (geo: BufferGeometry, [x, y, z]: readonly [number, number, number]) => [-1, 1].map((side) => { const g = joint(body, x, y, side * z); const m = solid(g, side > 0 ? geo : geo.clone(), 0, 0, 0, o.finish); if (side < 0) { m.scale.z = -1; m.material.side = 2; } return g; }) as [Group, Group];
    const arms = pair(o.arm, o.shoulder);
    const legs = pair(o.leg, o.hip);
    const more = o.more?.(body);
    return (p, m) => {
      const raise = m.windup * 2.5 + m.strike * 0.9;
      arms.forEach((a, i) => { a.rotation.z = raise + (i ? -1 : 1) * m.walk * 0.35; });
      legs.forEach((l, i) => { l.rotation.z = (i ? 1 : -1) * m.walk * 0.4; });
      body.position.y = Math.abs(m.walk) * 0.12;
      core.scale.setScalar(1 + m.windup * (0.35 + Math.sin(p.time * 40) * 0.15) + Math.sin(p.time * 4) * 0.08);
      head.rotation.y = Math.sin(p.time * 0.9) * 0.15;
      more?.(p, m);
    };
  }, { big: true, pace: 5 });
}

/** A chain of segments that follows a wave: tails, tentacles, worms. */
export function chain(parent: Object3D, n: number, make: (i: number, k: number) => BufferGeometry, step: number, finish?: Finish): Group[] {
  const out: Group[] = [];
  let at = parent;
  for (let i = 0; i < n; i++) { const g = joint(at, 0, i === 0 ? 0 : step); solid(g, make(i, i / Math.max(1, n - 1)), 0, 0, 0, finish); out.push(g); at = g; }
  return out;
}

/** Barrel with bands, used as a body by several robots. */
export const barrel = (r: number, h: number, color: number, band: number, y = 0) => bake(cyl(r, r, h, 10, color, [0, y, 0]), cyl(r * 1.06, r * 1.06, h * 0.12, 10, band, [0, y + h * 0.3, 0]), cyl(r * 1.06, r * 1.06, h * 0.12, 10, band, [0, y - h * 0.3, 0]));
