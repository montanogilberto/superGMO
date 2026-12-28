import { Bone, Group, MathUtils, MeshStandardMaterial, SkinnedMesh, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { wrapAngle } from '@sgmo/shared';
import monsterUrl from '../assets/monster.glb?url';
import { disposeTree, makeEnemy, softFlasher, type Actor } from './models';
import { footfall, makeLeg, straighten } from './players';

let loaded: Group | null = null;

/** Downloads the boss. If it is missing (network error) the match still starts, with the simple figure in its place. */
export async function loadBoss(): Promise<void> {
  if (loaded) return;
  try {
    const res = await fetch(monsterUrl, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { scene } = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '');
    straighten(scene);
    loaded = scene;
  } catch (e) { console.warn('[game] boss model not available, using the simple figure', e); }
}

export function makeBoss(): Actor { return loaded ? makeMonster(loaded) : makeEnemy('boss'); }

const GLOW = 2;

/** The Iron Colossus (art/rig_monster.py): a horned beast with a cannon on its shoulder. Faces +X, feet at y = 0. */
function makeMonster(source: Group): Actor {
  const root = new Group();
  const body = clone(source);
  root.add(body);
  // Bright enough to bloom, and left alone by the hit flash.
  const lamps = new MeshStandardMaterial({ color: 0xff5a1f, emissive: 0xff4a10, emissiveIntensity: GLOW });
  body.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const { name } = o.material as MeshStandardMaterial;
    o.material = name === 'Glow' ? lamps : new MeshStandardMaterial({ vertexColors: true, roughness: name === 'Metal' ? 0.45 : 0.8, metalness: name === 'Metal' ? 0.4 : 0 });
    o.castShadow = name !== 'Glow';
    o.receiveShadow = true;
    o.frustumCulled = false; // its bounds are those of the resting pose
  });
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
  const flash = softFlasher(root);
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
    dispose: () => { disposeTree(root); body.traverse((o) => { if (o instanceof SkinnedMesh) o.skeleton.dispose(); }); },
    animate(p) {
      flash.tick();
      const dt = last === null ? 0 : MathUtils.clamp(p.time - last, 0, 0.1);
      last = p.time;
      const ease = (speed: number) => 1 - Math.exp(-speed * dt);

      // The real speed over the ground sets the stride, so the feet don't slide. Negative = backwards.
      if (dt > 0) {
        const dx = root.position.x - at.x;
        const dz = root.position.z - at.z;
        const speed = Math.hypot(dx, dz) / dt;
        const ahead = Math.cos(wrapAngle(Math.atan2(-dz, dx) - root.rotation.y));
        velocity += ((speed > 14 ? 0 : speed * ahead) - velocity) * ease(10); // faster than that: it has just appeared
      }
      at.x = root.position.x; at.z = root.position.z;
      const walking = p.moving && Math.abs(velocity) > 0.2;
      w.move += ((walking ? 1 : 0) - w.move) * ease(7);
      w.windup += ((p.windup ? 1 : 0) - w.windup) * ease(p.windup ? 7 : 14);
      w.attack += ((p.attack ? 1 : 0) - w.attack) * ease(p.attack ? 18 : 5);

      const contact = 0.62;
      const stride = 0.5;
      if (walking) cycle = MathUtils.euclideanModulo(cycle + (dt * velocity * contact) / (2 * stride), 1);
      const turn = cycle * Math.PI * 2;
      const breath = Math.sin(p.time * 1.8);
      const sway = Math.sin(turn) * w.move;

      // Winding up it rears back; attacking it throws its weight forwards.
      hips.position.y = hipHeight - 0.05 * w.move + Math.cos(turn * 2) * 0.05 * w.move - 0.1 * w.windup - 0.22 * w.attack + breath * 0.012;
      hips.position.x = hipsX - 0.15 * w.windup + 0.2 * w.attack;
      hips.rotation.y = sway * 0.1;
      const lean = 0.24 * w.windup - 0.2 * w.attack - 0.04 * w.move + breath * 0.015;
      spine.rotation.set(sway * 0.05, -sway * 0.16, lean);
      const shake = p.windup ? Math.sin(p.time * 38) * 0.02 * w.windup : 0;
      head.rotation.set(0, Math.sin(p.time * 0.9) * 0.14 * (1 - w.windup) + sway * 0.06 + shake, -lean * 0.7 + 0.08 * w.windup);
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
      tail.forEach((t, i) => { t.rotation.y = Math.sin(p.time * 1.7 - i * 0.7) * 0.09 + Math.sin(turn - i * 0.6) * 0.09 * w.move; t.rotation.z = Math.sin(p.time * 1.1 - i * 0.5) * 0.02 - (i === 0 ? lean * 0.3 : 0); });

      cannon.position.x = cannonX - 0.14 * w.attack * (0.5 + 0.5 * Math.sin(p.time * 18));
      cannon.rotation.z = -lean * 0.8;
      lamps.emissiveIntensity = GLOW * (1 + 0.12 * Math.sin(p.time * 4) + w.windup * (1.1 + 0.5 * Math.sin(p.time * 40)) + w.attack * 0.6);
    },
  };
}
