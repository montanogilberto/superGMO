import { Bone, BufferAttribute, Group, MathUtils, MeshStandardMaterial, SkinnedMesh, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { wrapAngle } from '@sgmo/shared';
import monsterUrl from '../assets/monster.glb?url';
import smallUrl from '../assets/monster-small.glb?url';
import { flasher, softFlasher, type Actor } from './models';
import { footfall, makeLeg, straighten } from './players';

type Kind = 'grunt' | 'gunner' | 'boss';
interface Breed {
  url: string; scale: number; cannon: boolean; lamps: number;
  /** Purple plates instead of red. */
  purple?: boolean;
  /** Half a step, before scaling, and the part of the cycle a foot is on the ground. */
  stride: number; contact: number;
}
const BREEDS: Readonly<Record<Kind, Breed>> = {
  // Runs at the players and claws them.
  grunt: { url: smallUrl, scale: 0.42, cannon: false, lamps: 0xffa020, stride: 0.8, contact: 0.45 },
  // Keeps its distance and shoots.
  gunner: { url: smallUrl, scale: 0.42, cannon: true, lamps: 0xd070ff, purple: true, stride: 0.7, contact: 0.52 },
  // The Iron Colossus.
  boss: { url: monsterUrl, scale: 1, cannon: true, lamps: 0xff4a10, stride: 0.5, contact: 0.62 },
};
const loaded: Partial<Record<Kind, Group>> = {};

/** Downloads the monsters. If one is missing (network error) the match still starts, with the simple figure in its place. */
export async function loadMonsters(): Promise<void> {
  const files = new Map<string, Promise<ArrayBuffer>>();
  const download = async (url: string) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.arrayBuffer();
  };
  await Promise.all((Object.keys(BREEDS) as Kind[]).map(async (kind) => {
    if (loaded[kind]) return;
    const { url, purple } = BREEDS[kind];
    try {
      if (!files.has(url)) files.set(url, download(url));
      const { scene } = await new GLTFLoader().parseAsync(await files.get(url)!, '');
      straighten(scene);
      if (purple) scene.traverse((o) => { if (o instanceof SkinnedMesh) paintPurple(o.geometry.getAttribute('color') as BufferAttribute); });
      loaded[kind] = scene;
    } catch (e) { console.warn('[game] monster model not available, using the simple figure', e); }
  }));
}

/** Only what is red changes; steel, claws and teeth stay. */
function paintPurple(color: BufferAttribute): void {
  for (let i = 0; i < color.count; i++) {
    const [r, g, b] = [color.getX(i), color.getY(i), color.getZ(i)];
    const red = MathUtils.clamp((r - Math.max(g, b)) / Math.max(r, 1e-4), 0, 1);
    color.setXYZ(i, MathUtils.lerp(r, r * 0.5, red), MathUtils.lerp(g, g * 1.4, red), MathUtils.lerp(b, r * 1.2, red));
  }
}

/** `simple` makes the figure that stands in for a missing model. */
export function makeFoe(kind: Kind, simple: () => Actor): Actor {
  const model = loaded[kind];
  return model ? makeMonster(model, BREEDS[kind]) : simple();
}

const GLOW = 2;
/** From the joint of the cannon to the end of its barrel. */
const MUZZLE = new Vector3(0.79, 0.5, 0);

/** A horned beast with metal parts (art/rig_monster.py). Faces +X, feet at y = 0. */
function makeMonster(source: Group, breed: Breed): Actor {
  const root = new Group();
  const body = clone(source);
  root.add(body);
  body.scale.setScalar(breed.scale);
  // Bright enough to bloom, and left alone by the hit flash.
  const lamps = new MeshStandardMaterial({ color: breed.lamps, emissive: breed.lamps, emissiveIntensity: GLOW });
  const unarmed: SkinnedMesh[] = [];
  body.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const { name } = o.material as MeshStandardMaterial;
    if (!breed.cannon && name.startsWith('Cannon')) unarmed.push(o);
    const glows = name.endsWith('Glow');
    const steel = name === 'Metal' || name === 'Cannon';
    o.material = glows ? lamps : new MeshStandardMaterial({ vertexColors: true, roughness: steel ? 0.45 : 0.8, metalness: steel ? 0.4 : 0 });
    o.castShadow = !glows;
    o.receiveShadow = true;
    o.frustumCulled = false; // its bounds are those of the resting pose
  });
  for (const o of unarmed) o.removeFromParent();
  const bone = (name: string): Object3D => {
    const b = body.getObjectByName(name);
    if (!(b instanceof Bone)) throw new Error(`monster.glb has no bone ${name}`);
    return b;
  };
  const [hips, spine, head, jaw, cannon] = [bone('Hips'), bone('Spine'), bone('Head'), bone('Jaw'), bone('Cannon')];
  const tail = [1, 2, 3, 4].map((i) => bone(`Tail${i}`));
  const sides = (['Left', 'Right'] as const).map((side) => ({
    // Seen from behind, its right is +Z.
    sign: side === 'Right' ? 1 : -1,
    leg: makeLeg(bone(`${side}UpLeg`), bone(`${side}Leg`), bone(`${side}Foot`), hips.position),
    arm: bone(`${side}Arm`), fore: bone(`${side}ForeArm`), hand: bone(`${side}Hand`),
  }));
  const flash = breed.scale < 1 ? flasher(root) : softFlasher(root);
  /** So that a group doesn't breathe in step. */
  const phase = Math.random() * 10;
  const hipHeight = hips.position.y;
  const hipsX = hips.position.x;
  const cannonX = cannon.position.x;
  const at = { x: 0, z: 0 };
  let last: number | null = null;
  let velocity = 0;
  let cycle = 0;
  /** How much of each pose shows, 0 to 1. */
  const w = { move: 0, windup: 0, attack: 0 };
  return {
    root,
    flash: flash.hit,
    ...(breed.cannon && { muzzle: () => { cannon.updateWorldMatrix(true, false); return cannon.localToWorld(MUZZLE.clone()); } }),
    // The geometry is shared with the others of its breed.
    dispose: () => body.traverse((o) => { if (o instanceof SkinnedMesh) { o.skeleton.dispose(); (o.material as MeshStandardMaterial).dispose(); } }),
    animate(p) {
      flash.tick();
      const time = p.time + phase;
      const dt = last === null ? 0 : MathUtils.clamp(p.time - last, 0, 0.1);
      last = p.time;
      const ease = (speed: number) => 1 - Math.exp(-speed * dt);

      // The real speed over the ground sets the stride, so the feet don't slide. Negative = backwards.
      if (dt > 0) {
        const dx = root.position.x - at.x;
        const dz = root.position.z - at.z;
        const speed = Math.hypot(dx, dz) / dt;
        const ahead = Math.cos(wrapAngle(Math.atan2(-dz, dx) - root.rotation.y));
        velocity += ((speed > 14 ? 0 : (speed * ahead) / breed.scale) - velocity) * ease(10); // faster than that: it has just appeared
      }
      at.x = root.position.x; at.z = root.position.z;
      const walking = p.moving && Math.abs(velocity) > 0.2;
      w.move += ((walking ? 1 : 0) - w.move) * ease(7);
      w.windup += ((p.windup ? 1 : 0) - w.windup) * ease(p.windup ? 7 : 14);
      w.attack += ((p.attack ? 1 : 0) - w.attack) * ease(p.attack ? 18 : 5);

      const { contact, stride } = breed;
      if (walking) cycle = MathUtils.euclideanModulo(cycle + (dt * velocity * contact) / (2 * stride), 1);
      const turn = cycle * Math.PI * 2;
      const breath = Math.sin(time * 1.8);
      const sway = Math.sin(turn) * w.move;

      // Winding up it rears back; attacking it throws its weight forwards.
      hips.position.y = hipHeight - 0.05 * w.move + Math.cos(turn * 2) * 0.05 * w.move - 0.1 * w.windup - 0.22 * w.attack + breath * 0.012;
      hips.position.x = hipsX - 0.15 * w.windup + 0.2 * w.attack;
      hips.rotation.y = sway * 0.1;
      const lean = 0.24 * w.windup - 0.2 * w.attack - 0.04 * w.move + breath * 0.015;
      spine.rotation.set(sway * 0.05, -sway * 0.16, lean);
      const shake = p.windup ? Math.sin(time * 38) * 0.02 * w.windup : 0;
      head.rotation.set(0, Math.sin(time * 0.9) * 0.14 * (1 - w.windup) + sway * 0.06 + shake, -lean * 0.7 + 0.08 * w.windup);
      // The model's mouth is wide open: it only roars that wide when it attacks.
      jaw.rotation.z = 0.24 * (1 - Math.max(w.windup, w.attack)) + breath * 0.03 - 0.1 * w.attack;

      sides.forEach(({ sign, leg, arm, fore, hand }, i) => {
        const f = footfall((cycle + i * 0.5) % 1, contact);
        leg.place(f.along * stride * w.move, (0.32 * f.lift + f.heel * 0.06) * w.move, 0, (-f.heel * 0.4 + f.toe * 0.2) * w.move, hips.position.y);
        const swing = sway * (i === 0 ? 1 : -1) * 0.28;
        arm.rotation.set(sign * (-0.3 * w.windup - 0.06), 0, swing + 0.95 * w.windup + 0.35 * w.attack + breath * 0.025);
        fore.rotation.z = 0.35 * w.windup + 0.2 * w.attack + Math.max(0, swing) * 0.5;
        hand.rotation.z = 0.3 * w.windup - 0.25 * w.attack + breath * 0.04;
      });

      // The wave travels down the tail.
      tail.forEach((t, i) => { t.rotation.y = Math.sin(time * 1.7 - i * 0.7) * 0.09 + Math.sin(turn - i * 0.6) * 0.09 * w.move; t.rotation.z = Math.sin(time * 1.1 - i * 0.5) * 0.02 - (i === 0 ? lean * 0.3 : 0); });

      cannon.position.x = cannonX - 0.14 * w.attack * (0.5 + 0.5 * Math.sin(time * 18));
      cannon.rotation.z = -lean * 0.8 - 0.25 * w.attack; // down at the players
      if (!flash.lit) lamps.emissiveIntensity = GLOW * (1 + 0.12 * Math.sin(time * 4) + w.windup * (1.1 + 0.5 * Math.sin(time * 40)) + w.attack * 0.6);
    },
  };
}
