import {
  BoxGeometry, CapsuleGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, OctahedronGeometry, RingGeometry, SphereGeometry, TorusGeometry, type BufferGeometry, type Material, type Object3D, type Vector3,
} from 'three';
import type { PickupKind, WeaponId } from '@sgmo/shared';

export const SLOT_COLORS = [0x3b8cff, 0xff4d4d] as const;

const mat = (color: number, o: { emissive?: number; glow?: number; metal?: number; rough?: number } = {}) =>
  new MeshStandardMaterial({ color, emissive: o.emissive ?? 0, emissiveIntensity: o.glow ?? 1, metalness: o.metal ?? 0, roughness: o.rough ?? 0.85, flatShading: true });

function part(parent: Object3D, geo: BufferGeometry, material: Material, x = 0, y = 0, z = 0, shadow = true): Mesh {
  const m = new Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  parent.add(m);
  return m;
}

export interface Pose { moving: boolean; crouch: boolean; /** Lying face down. */ prone: boolean; airborne: boolean; down: boolean; windup: boolean; attack: boolean; time: number; /** On a T-Rex: height of its saddle over its feet, which are where `root` is. */ saddle?: number; /** Going up a wall. */ climbing?: boolean; /** Aiming up (+) or down, in radians. */ pitch?: number; /** What a player carries. */ weapon?: WeaponId }
export interface Actor { root: Group; animate(p: Pose): void; flash(): void; dispose(): void; /** Where its shots come out, in the world. */ muzzle?(): Vector3 }

export function disposeTree(root: Object3D): void {
  root.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: Material) => m.dispose()); } });
}

/** Set from the graphics settings; 1 = as designed. */
export const hitFlash = { strength: 1 };

/** White flash when hit, by briefly raising the emissive colour. */
export function flasher(root: Object3D) {
  const mats: { m: MeshStandardMaterial; hex: number; i: number }[] = [];
  root.traverse((o) => { if (o instanceof Mesh && o.material instanceof MeshStandardMaterial) mats.push({ m: o.material, hex: o.material.emissive.getHex(), i: o.material.emissiveIntensity }); });
  let until = 0;
  let on = false;
  return {
    /** Showing white right now. */
    get lit() { return on; },
    hit: () => { until = performance.now() + 70; },
    tick: () => {
      const want = performance.now() < until;
      if (want === on) return;
      on = want;
      for (const { m, hex, i } of mats) { m.emissive.setHex(want ? 0xffffff : hex); m.emissiveIntensity = want ? 0.8 * hitFlash.strength : i; }
    },
  };
}

export function makeRifle(accent: number): Group {
  const gun = new Group();
  const dark = mat(0x1c2420, { metal: 0.4, rough: 0.5 });
  part(gun, new BoxGeometry(0.7, 0.11, 0.09), dark);
  part(gun, new BoxGeometry(0.12, 0.2, 0.07), dark, -0.05, -0.13, 0);
  part(gun, new BoxGeometry(0.2, 0.05, 0.1), mat(accent, { emissive: accent, glow: 0.35 }), 0.12, 0.07, 0);
  return gun;
}

/** Two-legged fighter facing +X, feet at y = 0. Every world dresses it in its own way. */
export function humanoid(c: { suit: number; vest: number; skin: number; accent: number; gun: boolean; bulk?: number; /** Adds hats, tanks, armour... to the moving parts. */ dress?: (on: { torso: Group; head: Mesh; armR: Group }) => void }): Actor {
  const root = new Group();
  const body = new Group();
  root.add(body);
  const b = c.bulk ?? 1;
  const suit = mat(c.suit);
  const vest = mat(c.vest);
  const skin = mat(c.skin);
  const dark = mat(0x1c2420, { metal: 0.4, rough: 0.5 });
  const accent = mat(c.accent, { emissive: c.accent, glow: 0.35 });

  const torso = new Group();
  torso.position.y = 0.78;
  body.add(torso);
  part(torso, new BoxGeometry(0.36 * b, 0.55, 0.52 * b), suit, 0, 0.28, 0);
  part(torso, new BoxGeometry(0.42 * b, 0.36, 0.56 * b), vest, 0, 0.34, 0);
  part(torso, new BoxGeometry(0.2, 0.4, 0.38), dark, -0.29 * b, 0.32, 0);
  part(torso, new BoxGeometry(0.44 * b, 0.07, 0.58 * b), accent, 0, 0.1, 0);
  const head = part(torso, new IcosahedronGeometry(0.2, 1), skin, 0.02, 0.76, 0);
  part(head, new SphereGeometry(0.225, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), vest, -0.02, 0.03, 0);
  part(head, new BoxGeometry(0.1, 0.07, 0.3), accent, 0.17, 0.01, 0);

  const limb = (x: number, y: number, z: number, h: number, w: number, m: Material, tip: Material) => {
    const g = new Group();
    g.position.set(x, y, z);
    part(g, new BoxGeometry(w, h, w), m, 0, -h / 2, 0);
    part(g, new BoxGeometry(w * 1.5, 0.12, w * 1.15), tip, w * 0.3, -h, 0);
    return g;
  };
  const legL = limb(0, 0.8, -0.14 * b, 0.72, 0.18 * b, suit, dark);
  const legR = limb(0, 0.8, 0.14 * b, 0.72, 0.18 * b, suit, dark);
  body.add(legL, legR);
  const armL = limb(0, 0.52, -0.34 * b, 0.45, 0.14 * b, suit, skin);
  const armR = limb(0, 0.52, 0.34 * b, 0.45, 0.14 * b, suit, skin);
  torso.add(armL, armR);
  if (c.gun) {
    const gun = makeRifle(c.accent);
    gun.position.set(0.42, 0.36, 0.16);
    torso.add(gun);
  }

  c.dress?.({ torso, head, armR });

  const flash = flasher(root);
  let lean = 0;
  return {
    root,
    flash: flash.hit,
    dispose: () => disposeTree(root),
    animate(p) {
      flash.tick();
      const swing = p.moving && !p.airborne ? Math.sin(p.time * 13) * 0.85 : 0;
      legL.rotation.z = p.airborne ? 0.9 : p.prone ? swing * 0.3 : p.crouch ? 1.35 : swing;
      legR.rotation.z = p.airborne ? -0.5 : p.prone ? -swing * 0.3 : p.crouch ? -0.9 : -swing;
      const drop = p.crouch ? 0.42 : 0;
      body.position.y += (-drop + (p.moving ? Math.abs(Math.sin(p.time * 13)) * 0.05 : Math.sin(p.time * 2.5) * 0.012) - body.position.y) * 0.4;
      const armBase = p.prone ? 2.6 : c.gun ? 1.25 : p.windup ? 2.7 : p.attack ? 1.2 : 0;
      armL.rotation.z = c.gun ? armBase : armBase || -swing;
      armR.rotation.z = c.gun ? armBase : armBase || swing;
      torso.rotation.z = p.windup ? 0.15 : p.moving ? -0.12 : 0;
      lean += ((p.down ? Math.PI / 2 : p.prone ? -Math.PI / 2 : 0) - lean) * 0.2;
      root.rotation.order = 'YZX';
      root.rotation.z = lean;
    },
  };
}

export function drone(): Actor {
  const root = new Group();
  const shell = mat(0x4a5560, { metal: 0.6, rough: 0.4 });
  part(root, new SphereGeometry(0.42, 10, 8), shell, 0, 0.4, 0).scale.y = 0.65;
  part(root, new SphereGeometry(0.15, 8, 6), mat(0xff3b2f, { emissive: 0xff3b2f, glow: 2 }), 0.33, 0.34, 0, false);
  const rotors: Mesh[] = [];
  for (const [x, z] of [[0.4, 0.45], [0.4, -0.45], [-0.4, 0.45], [-0.4, -0.45]] as const) {
    part(root, new CylinderGeometry(0.03, 0.03, 0.3, 5), shell, x, 0.5, z);
    rotors.push(part(root, new BoxGeometry(0.62, 0.02, 0.06), mat(0xaab4bd), x, 0.66, z, false));
  }
  const flash = flasher(root);
  return {
    root, flash: flash.hit, dispose: () => disposeTree(root),
    animate(p) { flash.tick(); rotors.forEach((r, i) => { r.rotation.y = p.time * 34 + i; }); root.rotation.z = p.moving ? -0.18 : 0; root.children[0]!.position.y = 0.4 + Math.sin(p.time * 4) * 0.05; },
  };
}

export function generator(): Actor {
  const root = new Group();
  const steel = mat(0x59636b, { metal: 0.6, rough: 0.45 });
  part(root, new CylinderGeometry(1.3, 1.5, 0.5, 8), steel, 0, 0.25, 0);
  const core = part(root, new CylinderGeometry(0.75, 0.75, 2, 10), mat(0xffa21f, { emissive: 0xff7a00, glow: 1.4 }), 0, 1.5, 0);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; part(root, new BoxGeometry(0.28, 2.3, 0.28), steel, Math.cos(a) * 1.05, 1.6, Math.sin(a) * 1.05); }
  part(root, new CylinderGeometry(1.25, 1.05, 0.4, 8), steel, 0, 2.8, 0);
  part(root, new ConeGeometry(0.16, 1.1, 6), steel, 0, 3.5, 0);
  const flash = flasher(root);
  return { root, flash: flash.hit, dispose: () => disposeTree(root), animate(p) { flash.tick(); const s = 1 + Math.sin(p.time * 6) * 0.05; core.scale.set(s, 1, s); } };
}

/** Warm pulse for something so big, and hit so often, that `flasher` would keep it white. Its lamps keep their own colour. */
export function softFlasher(root: Object3D) {
  const mats = new Set<MeshStandardMaterial>();
  root.traverse((o) => { if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.material.emissiveIntensity <= 1) mats.add(o.material); });
  for (const m of mats) m.emissive.setHex(0xffb890);
  let from = -1e9;
  return {
    lit: false,
    // One pulse ends before the next begins, so steady fire reads as separate hits.
    hit: () => { if (performance.now() - from > 170) from = performance.now(); },
    tick: () => { const k = Math.max(0, 1 - (performance.now() - from) / 170); for (const m of mats) m.emissiveIntensity = 0.22 * hitFlash.strength * k * k; },
  };
}

/** The Iron Colossus when its model (monster.ts) could not be downloaded: an ape-shaped machine. */
export function colossus(): Actor {
  const root = new Group();
  const body = new Group();
  root.add(body);
  const steel = mat(0x3d474f, { metal: 0.7, rough: 0.4 });
  const plate = mat(0x7a2f22, { metal: 0.45, rough: 0.5 });
  const glow = mat(0xff5a1f, { emissive: 0xff4a10, glow: 2 });
  part(body, new DodecahedronGeometry(1.35, 0), steel, 0, 2.6, 0).scale.set(1, 1.05, 1.35);
  part(body, new BoxGeometry(1, 1.2, 2.2), plate, 0.6, 2.8, 0);
  const core = part(body, new SphereGeometry(0.42, 12, 10), glow, 1.08, 2.6, 0, false);
  const head = new Group();
  head.position.set(0.75, 4, 0);
  body.add(head);
  part(head, new BoxGeometry(0.95, 0.8, 0.9), steel);
  part(head, new BoxGeometry(0.4, 0.3, 0.8), plate, 0.5, -0.28, 0);
  part(head, new BoxGeometry(0.1, 0.13, 0.22), glow, 0.5, 0.12, 0.22, false);
  part(head, new BoxGeometry(0.1, 0.13, 0.22), glow, 0.5, 0.12, -0.22, false);
  const arm = (side: number) => {
    const g = new Group();
    g.position.set(0.2, 3.4, side * 1.65);
    body.add(g);
    part(g, new DodecahedronGeometry(0.62, 0), plate);
    part(g, new CylinderGeometry(0.32, 0.42, 1.5, 7), steel, 0, -0.95, 0);
    part(g, new CylinderGeometry(0.46, 0.6, 1.3, 7), plate, 0.1, -2.1, 0);
    part(g, new DodecahedronGeometry(0.62, 0), steel, 0.15, -2.85, 0);
    return g;
  };
  const armL = arm(-1);
  const armR = arm(1);
  const leg = (side: number) => { const g = new Group(); g.position.set(-0.2, 1.7, side * 0.75); body.add(g); part(g, new CylinderGeometry(0.42, 0.55, 1.5, 7), steel, 0, -0.75, 0); part(g, new BoxGeometry(1.1, 0.35, 0.8), plate, 0.2, -1.5, 0); return g; };
  const legL = leg(-1);
  const legR = leg(1);
  const flash = softFlasher(root);
  let raise = 0;
  return {
    root, flash: flash.hit, dispose: () => disposeTree(root),
    animate(p) {
      flash.tick();
      const walk = p.moving ? Math.sin(p.time * 5) : 0;
      raise += ((p.windup ? 2.5 : p.attack ? 0.9 : 0) - raise) * (p.windup ? 0.12 : 0.35);
      armL.rotation.z = raise + walk * 0.35;
      armR.rotation.z = raise - walk * 0.35;
      legL.rotation.z = -walk * 0.4;
      legR.rotation.z = walk * 0.4;
      body.position.y = Math.abs(walk) * 0.12;
      core.scale.setScalar(p.windup ? 1.35 + Math.sin(p.time * 40) * 0.15 : 1 + Math.sin(p.time * 4) * 0.08);
      head.rotation.y = Math.sin(p.time * 0.9) * 0.15;
    },
  };
}


export const PICKUP_COLORS: Record<PickupKind, number> = {
  health: 0x4dff88, spread: 0xffb020, laser: 0x4de1ff, life: 0xff6fb5, meat: 0xff7a45, heal: 0x3dffa0, power: 0xff5a30, energy: 0xffe030, guard: 0x4a9bff, haste: 0x30f0d8, crit: 0xd060ff,
  plasma: 0x7dff5a, rail: 0x5ab0ff, storm: 0xffc83a, omega: 0xff40d0,
};
/** Drawn as a gun: the better weapons. */
const GUNS: Partial<Record<PickupKind, number>> = { plasma: 1, rail: 1.15, storm: 1.3, omega: 1.5 };
export function makePickup(kind: PickupKind): Group {
  const g = new Group();
  const c = PICKUP_COLORS[kind];
  const m = mat(c, { emissive: c, glow: 0.7 });
  const icon = new Group();
  icon.position.y = 0.75;
  g.add(icon);
  if (kind === 'health') { part(icon, new BoxGeometry(0.55, 0.18, 0.18), m); part(icon, new BoxGeometry(0.18, 0.55, 0.18), m); }
  else if (kind === 'spread') for (const a of [-0.5, 0, 0.5]) part(icon, new ConeGeometry(0.1, 0.5, 6), m, a * 0.5, 0, 0).rotation.z = -a;
  else if (kind === 'laser') part(icon, new CapsuleGeometry(0.1, 0.5, 4, 8), m).rotation.z = 0.8;
  else if (kind === 'meat') { // on the bone
    icon.rotation.z = 0.6;
    part(icon, new CapsuleGeometry(0.25, 0.2, 6, 14), mat(0xa8371f, { emissive: 0x7a1f10, glow: 0.5, rough: 0.55 })).rotation.z = Math.PI / 2;
    const bone = mat(0xfff0d8, { emissive: 0xfff0d8, glow: 0.3 });
    part(icon, new CapsuleGeometry(0.065, 0.95, 4, 8), bone).rotation.z = Math.PI / 2;
    for (const x of [-0.54, 0.54]) for (const y of [-0.07, 0.07]) part(icon, new SphereGeometry(0.1, 10, 8), bone, x, y, 0);
  } else if (kind === 'heal') { // a sphere with a cross inside
    part(icon, new SphereGeometry(0.42, 18, 12), new MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.35, transparent: true, opacity: 0.35, depthWrite: false }), 0, 0, 0, false);
    const white = mat(0xffffff, { emissive: 0xffffff, glow: 0.6 });
    part(icon, new BoxGeometry(0.44, 0.13, 0.13), white);
    part(icon, new BoxGeometry(0.13, 0.44, 0.13), white);
  } else if (kind === 'power') { part(icon, new ConeGeometry(0.28, 0.34, 4), m, 0, 0.2, 0); part(icon, new BoxGeometry(0.2, 0.4, 0.2), m, 0, -0.16, 0); }
  else if (kind === 'energy') for (const side of [-1, 1]) part(icon, new ConeGeometry(0.16, 0.52, 4), m, side * 0.09, side * 0.2, 0).rotation.z = side > 0 ? 0.25 : Math.PI + 0.25; // a bolt
  else if (kind === 'guard') { part(icon, new CylinderGeometry(0.32, 0.32, 0.1, 6), m, 0, 0.06, 0).rotation.x = Math.PI / 2; part(icon, new ConeGeometry(0.28, 0.3, 6), m, 0, -0.28, 0).rotation.x = Math.PI; }
  else if (kind === 'haste') for (const x of [-0.2, 0.16]) part(icon, new ConeGeometry(0.24, 0.32, 3), m, x, 0, 0).rotation.z = -Math.PI / 2;
  else if (kind === 'crit') for (let i = 0; i < 3; i++) part(icon, new OctahedronGeometry(0.4), m).scale.set(i === 0 ? 1 : 0.25, i === 1 ? 1 : 0.25, i === 2 ? 1 : 0.25);
  else if (GUNS[kind]) { const gun = makeRifle(c); gun.scale.setScalar(1.35 * GUNS[kind]!); gun.rotation.z = 0.35; icon.add(gun); part(icon, new TorusGeometry(0.62, 0.03, 6, 28), m, 0, 0, 0, false); }
  else part(icon, new OctahedronGeometry(0.32), m);
  const ring = part(g, new TorusGeometry(0.5, 0.04, 6, 24), new MeshBasicMaterial({ color: c }), 0, 0.06, 0, false);
  ring.rotation.x = Math.PI / 2;
  return g;
}

/** The weak point of a boss: a bright core inside a ring that faces the camera. Drawn over the boss, because bodies are not as round as the rules say. */
export function makeWeakPoint(): { root: Group; animate(time: number): void } {
  const bright = (color: number) => new MeshBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false });
  const root = new Group();
  const core = part(root, new IcosahedronGeometry(0.32, 1), bright(0xffe860), 0, 0, 0, false);
  const ring = part(root, new TorusGeometry(0.72, 0.08, 6, 28), bright(0xff3818), 0, 0, 0, false);
  core.renderOrder = ring.renderOrder = 5;
  return { root, animate: (time) => { core.scale.setScalar(1 + Math.sin(time * 9) * 0.2); ring.scale.setScalar(1 + Math.sin(time * 4.5) * 0.14); } };
}

/** Bubble around whoever carries a shield. */
export function makeShield(): Mesh {
  return new Mesh(new SphereGeometry(1.15, 20, 14), new MeshBasicMaterial({ color: PICKUP_COLORS.guard, transparent: true, opacity: 0.2, depthWrite: false }));
}

/** Coloured ring under each player, plus a floating marker. The gap between shapes keeps P1/P2 distinct without relying on colour. */
export function makeMarker(slot: number): { root: Group; arrow: Object3D; revive: Mesh } {
  const root = new Group();
  const m = new MeshBasicMaterial({ color: SLOT_COLORS[slot]!, transparent: true, opacity: 0.85, depthWrite: false });
  const ring = new Mesh(new RingGeometry(0.55, 0.68, slot === 0 ? 32 : 4), m);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  const arrow = new Group();
  for (let i = 0; i <= slot; i++) {
    const c = new Mesh(new ConeGeometry(0.16, 0.28, 4), m);
    c.rotation.x = Math.PI;
    c.position.set(slot === 0 ? 0 : (i - 0.5) * 0.36, 0, 0);
    arrow.add(c);
  }
  arrow.position.y = 2.35;
  const revive = new Mesh(new CircleGeometry(2.2, 40), new MeshBasicMaterial({ color: 0x4dff88, transparent: true, opacity: 0.22, depthWrite: false }));
  revive.rotation.x = -Math.PI / 2;
  revive.position.y = 0.04;
  revive.visible = false;
  root.add(ring, arrow, revive);
  return { root, arrow, revive };
}

/** A dark ball with a warning light. */
export function makeGrenade(): Group {
  const g = new Group();
  part(g, new IcosahedronGeometry(0.13, 1), mat(0x2f3a2a, { metal: 0.4, rough: 0.5 }));
  part(g, new BoxGeometry(0.07, 0.1, 0.07), mat(0xff3b2f, { emissive: 0xff3b2f, glow: 2 }), 0, 0.14, 0, false);
  return g;
}
