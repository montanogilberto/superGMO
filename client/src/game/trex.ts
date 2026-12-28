import { Bone, Group, MathUtils, MeshStandardMaterial, SkinnedMesh } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { wrapAngle } from '@sgmo/shared';
import trexUrl from '../assets/trex.glb?url';
import { disposeTree, flasher, humanoid, type Actor } from './models';
import { footfall, makeLeg, straighten } from './players';

/** Top of the saddle over the feet, standing still (art/rig_trex.py). */
const SEAT = 1.64;
/** The model is in mid-stride: this brings each foot under the hips. */
const STANCE = 0.243;
/** The model looks to its left: this turns its neck, and then its head, straight ahead. */
const STRAIGHT = -0.2;

export interface Trex extends Actor {
  /** Height of the saddle over its feet in the last frame. */
  seat(): number;
}

let loaded: Group | null = null;

/** Like the characters: without it the match still starts, with a simple figure in its place. */
export async function loadTrex(): Promise<void> {
  if (loaded) return;
  try {
    const res = await fetch(trexUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { scene } = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '');
    straighten(scene);
    loaded = scene;
  } catch (e) { console.warn('[game] T-Rex model not available, using a simple figure', e); }
}

/** Faces +X, feet at y = 0, with the saddle over the origin. */
export function makeTrex(): Trex {
  if (!loaded) {
    const figure = humanoid({ suit: 0x35592b, vest: 0x6e9440, skin: 0x6e9440, accent: 0x7a4322, gun: false, bulk: 1.6 });
    return { ...figure, seat: () => SEAT };
  }
  const root = new Group();
  const body = clone(loaded);
  root.add(body);
  body.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    const { name, color } = o.material as MeshStandardMaterial;
    const hide = name === 'Hide';
    o.material = new MeshStandardMaterial({ color: hide ? 0xffffff : color, vertexColors: hide, roughness: hide ? 0.8 : 0.6 });
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // its bounds are those of the resting pose
  });
  const bone = (name: string) => body.getObjectByName(name) as Bone;
  const [hips, neck, head] = [bone('Hips'), bone('Neck'), bone('Head')];
  const tail = [bone('Tail1'), bone('Tail2'), bone('Tail3')];
  const legs = (['Left', 'Right'] as const).map((side) => makeLeg(bone(`${side}UpLeg`), bone(`${side}Leg`), bone(`${side}Foot`), hips.position));
  const hipHeight = hips.position.y;
  const flash = flasher(root);

  let last: number | null = null;
  const at = { x: 0, z: 0 };
  const velocity = { x: 0, z: 0 };
  let heading = 0;
  let cycle = 0;
  /** Drags the tail and the head behind the turn. */
  let sweep = 0;
  let seat = SEAT;
  const w = { move: 0, air: 0 };
  return {
    root,
    flash: flash.hit,
    seat: () => seat,
    dispose: () => { disposeTree(root); body.traverse((o) => { if (o instanceof SkinnedMesh) o.skeleton.dispose(); }); },
    animate(p) {
      flash.tick();
      const want = root.rotation.y; // set by the engine; so much body takes a moment to follow
      const first = last === null;
      const dt = first ? 0 : Math.min(0.1, Math.max(0, p.time - last!));
      last = p.time;
      const ease = (speed: number) => 1 - Math.exp(-speed * dt);
      if (first) heading = want;
      if (dt > 0) {
        const vx = (root.position.x - at.x) / dt;
        const vz = (root.position.z - at.z) / dt;
        const jumped = Math.hypot(vx, vz) > 20;
        velocity.x += ((jumped ? 0 : vx) - velocity.x) * ease(14);
        velocity.z += ((jumped ? 0 : vz) - velocity.z) * ease(14);
      }
      at.x = root.position.x; at.z = root.position.z;
      const speed = Math.hypot(velocity.x, velocity.z);
      const walking = p.moving && speed > 0.5;

      const turned = wrapAngle(want - heading) * ease(11);
      heading = wrapAngle(heading + turned);
      root.rotation.y = heading;
      sweep += ((dt > 0 ? MathUtils.clamp((turned / dt) * 0.07, -0.45, 0.45) : 0) - sweep) * ease(6);
      w.move += ((walking && !p.airborne ? 1 : 0) - w.move) * ease(10);
      w.air += ((p.airborne ? 1 : 0) - w.air) * ease(12);

      // The stride follows the real speed over the ground, so the feet don't slide.
      const contact = MathUtils.clamp(0.62 - 0.03 * speed, 0.3, 0.6);
      const reachOut = MathUtils.clamp(0.26 + 0.026 * speed, 0.28, 0.5);
      if (walking) cycle = (cycle + (dt * speed * contact) / (2 * reachOut)) % 1;
      const run = MathUtils.clamp((speed - 3) / 6, 0, 1) * w.move;
      const beat = cycle * Math.PI * 2;
      const breath = Math.sin(p.time * 1.7);

      const lift = Math.cos(beat * 2) * 0.035 * w.move + breath * 0.008 * (1 - w.move) - 0.05 * run;
      hips.position.y = hipHeight + lift;
      const tip = -0.05 * run + Math.sin(beat * 2) * 0.02 * w.move + 0.1 * w.air;
      hips.rotation.set(Math.sin(beat) * 0.035 * w.move, 0, tip);
      seat = SEAT + lift;

      const travel = wrapAngle(Math.atan2(-velocity.z, velocity.x) - heading);
      legs.forEach((leg, i) => {
        const right = i === 1;
        const f = footfall((cycle + (right ? 0.5 : 0)) % 1, contact);
        let x = Math.cos(travel) * f.along * reachOut * w.move;
        const z = -Math.sin(travel) * f.along * reachOut * w.move;
        let y = ((0.16 + 0.16 * run) * f.lift + f.heel * 0.05) * w.move;
        let toe = (-f.heel * 0.5 - f.lift * 0.5 + f.toe * 0.25) * w.move;
        x = MathUtils.lerp(x, right ? -0.2 : 0.2, w.air); y = MathUtils.lerp(y, right ? 0.22 : 0.34, w.air); toe = MathUtils.lerp(toe, -0.6, w.air);
        leg.place(x + (right ? -STANCE : STANCE), y, z, toe, hips.position.y);
      });

      // Standing, it looks around; running, the head stays level and the tail balances it.
      const look = (Math.sin(p.time * 0.5) * 0.28 + Math.sin(p.time * 1.13) * 0.1) * (1 - w.move);
      neck.rotation.set(0, STRAIGHT + look * 0.5 + sweep * 0.6, breath * 0.02 - Math.sin(beat * 2 + 0.6) * 0.04 * w.move - 0.06 * run);
      head.rotation.set(0, STRAIGHT + look * 0.6 + sweep * 0.5, -tip - neck.rotation.z * 0.7 + breath * 0.015);
      tail.forEach((t, i) => {
        const wave = Math.sin(p.time * 1.3 - i * 0.9) * 0.09 * (1 - w.move) + Math.sin(beat - i * 0.8) * 0.1 * w.move;
        t.rotation.set(0, wave - sweep * 0.5, Math.sin(beat * 2 - i) * 0.025 * w.move + 0.07 * w.air);
      });
    },
  };
}
