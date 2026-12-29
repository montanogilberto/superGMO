import { Bone, DoubleSide, Group, MathUtils, Mesh, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CHARACTERS, wrapAngle, type CharacterId } from '@sgmo/shared';
import gilbertitoUrl from '../assets/gilbertito-boy.glb?url';
import gromUrl from '../assets/grom.glb?url';
import heavyUrl from '../assets/heavy-rifle.glb?url';
import soldierUrl from '../assets/soldier.glb?url';
import zulUrl from '../assets/zul.glb?url';
import { SLOT_COLORS, disposeTree, flasher, humanoid, makeRifle, type Actor } from './models';

/** What differs between the characters. Their skeletons have the same bones, but not the same proportions. */
interface Build {
  url: string;
  /** Rifle and wrists, in torso space. */
  rifle: [number, number, number];
  wristR: [number, number, number];
  wristL: [number, number, number];
  /** Height of his back when he lies on the ground. */
  lying: number;
}
const BUILDS: Readonly<Record<CharacterId, Build>> = {
  // Gael Soldier (art/rig_soldier.py, with the head and the camouflage of art/rig_gael_head.py).
  gael: { url: soldierUrl, rifle: [0.43, 0.15, 0.12], wristR: [0.29, 0.06, 0.16], wristL: [0.36, 0.09, 0.02], lying: 0.13 },
  // Gilbertito Soldier (art/rig_gilbertito_boy.py).
  gilbertito: { url: gilbertitoUrl, rifle: [0.43, 0.15, 0.12], wristR: [0.29, 0.06, 0.16], wristL: [0.36, 0.09, 0.02], lying: 0.19 },
  // The warriors (art/rig_warriors.py). Grom is broader and his waist is lower, so he holds the rifle further out and higher.
  grom: { url: gromUrl, rifle: [0.5, 0.23, 0.12], wristR: [0.36, 0.14, 0.16], wristL: [0.43, 0.17, 0.02], lying: 0.3 },
  zul: { url: zulUrl, rifle: [0.43, 0.13, 0.12], wristR: [0.29, 0.04, 0.16], wristL: [0.36, 0.07, 0.02], lying: 0.2 },
};
/** Lying face down: rifle in torso space, how far the chest is raised, distance from spine to belly, and how far back he lies (in hip heights). */
const PRONE_RIFLE = new Vector3(0.16, 0.62, 0.1);
const PRONE_ARCH = 0.3;
const PRONE_BELLY = 0.15;
const PRONE_BACK = 1.25;
/** Wrists on the heavy rifle, from its origin. The rifle's own are part of each Build. */
const HEAVY_GRIPS = { right: new Vector3(-0.14, -0.1, 0.04), left: new Vector3(0.1, -0.09, -0.04) };
let heavy: Group | null = null;
const loaded: Partial<Record<CharacterId, Group>> = {};

/** Downloads the character models. If one is missing (network error) the match still starts, with the simple figure in its place. */
export async function loadPlayers(): Promise<void> {
  await Promise.all([loadHeavy(), ...CHARACTERS.map(async (id) => {
    if (loaded[id]) return;
    try {
      const res = await fetch(BUILDS[id].url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { scene } = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '');
      straighten(scene);
      loaded[id] = scene;
    } catch (e) { console.warn('[game] character model not available, using the simple figure', e); }
  })]);
}

async function loadHeavy(): Promise<void> {
  if (heavy) return;
  try {
    const res = await fetch(heavyUrl, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    heavy = (await new GLTFLoader().parseAsync(await res.arrayBuffer(), '')).scene;
  } catch (e) { console.warn('[game] heavy rifle model not available, using the simple rifle', e); }
}

/** The heavy rifle (art/build_heavy_rifle.py), with its coil in the player's colour. */
function makeHeavy(color: number): Group {
  if (!heavy) return makeRifle(color);
  const gun = heavy.clone();
  gun.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const team = (o.material as MeshStandardMaterial).name === 'Team';
    o.material = team ? new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.5 }) : new MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.5 });
    o.castShadow = true;
  });
  return gun;
}

/** `slot` gives the vest colour, so two players with the same character can still be told apart. */
export function makePlayer(slot: number, character: CharacterId): Actor {
  const color = SLOT_COLORS[slot]!;
  const model = loaded[character];
  if (model) return makeSoldier(model, BUILDS[character], color);
  return humanoid({ suit: 0x4b5a3c, vest: color, skin: 0xd9a27a, accent: color, gun: true });
}

/** Blender bones point along the limb. Turns them all to the world axes without moving the body, so `rotation.z` swings any of them forward. */
export function straighten(scene: Group): void {
  scene.updateMatrixWorld(true);
  const joints = new Map<Object3D, Vector3>();
  const skins = new Set<SkinnedMesh>();
  scene.traverse((o) => { if (o instanceof Bone) joints.set(o, o.getWorldPosition(new Vector3())); else if (o instanceof SkinnedMesh) skins.add(o); });
  for (const [bone, at] of joints) { bone.quaternion.identity(); bone.position.copy(at).sub(joints.get(bone.parent!) ?? new Vector3()); }
  scene.updateMatrixWorld(true);
  for (const skin of skins) skin.skeleton.calculateInverses();
}

/** Bends a two-bone arm so the wrist reaches `target` (torso space). Bones rest unrotated, so directions are plain offsets. */
function reach(upper: Object3D, fore: Object3D, hand: Object3D, target: Vector3, elbowTowards: Vector3): void {
  const a = fore.position.length();
  const b = hand.position.length();
  const line = target.clone().sub(upper.position);
  const d = Math.min(line.length(), (a + b) * 0.995);
  line.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const out = elbowTowards.clone().addScaledVector(line, -elbowTowards.dot(line)).normalize();
  const elbow = line.clone().multiplyScalar(along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along)));
  const wrist = line.multiplyScalar(d);
  upper.quaternion.setFromUnitVectors(fore.position.clone().normalize(), elbow.clone().normalize());
  const world = new Quaternion().setFromUnitVectors(hand.position.clone().normalize(), wrist.sub(elbow).normalize());
  fore.quaternion.copy(upper.quaternion).invert().multiply(world);
}

/** On the T-Rex: his feet, from where they stand, and his hips over the saddle. */
const RIDER_FOOT = { x: 0.26, y: 0.42, z: 0.3 };
const RIDER_HIPS = 0.12;

/** A soldier with the vest in the player's colour. Faces +X, feet at y = 0. */
function makeSoldier(source: Group, build: Build, color: number): Actor {
  const root = new Group();
  const body = clone(source);
  root.add(body);
  body.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    // Whatever has a texture is shaded smoothly; anything painted by vertex, flat.
    const { name, map } = o.material as MeshStandardMaterial;
    o.material = new MeshStandardMaterial({ color: name === 'Team' ? color : 0xffffff, map, vertexColors: !map, roughness: 0.85, flatShading: !map, side: DoubleSide }); // the sleeves are open at the shoulder
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // its bounds are those of the resting pose
  });
  const bone = (name: string) => body.getObjectByName(name)!;
  const [hips, torso, head] = [bone('Hips'), bone('Spine'), bone('Head')];
  const legs = (['Left', 'Right'] as const).map((side) => makeLeg(bone(`${side}UpLeg`), bone(`${side}Leg`), bone(`${side}Foot`), hips.position));

  // The rifle hangs from the torso and both hands hold it.
  const rifle = new Group();
  rifle.position.set(...build.rifle);
  torso.add(rifle);
  const plainGun = makeRifle(color);
  const heavyGun = makeHeavy(color);
  heavyGun.visible = false;
  rifle.add(plainGun, heavyGun);
  const arms = ([['Right', build.wristR, [-0.3, -1, 0.7]], ['Left', build.wristL, [-0.2, -0.6, -1]]] as const).map(([side, wrist, elbow]) => ({
    heavyGrip: side === 'Right' ? HEAVY_GRIPS.right : HEAVY_GRIPS.left,
    upper: bone(`${side}Arm`), fore: bone(`${side}ForeArm`), hand: bone(`${side}Hand`), grip: new Vector3(...wrist).sub(rifle.position), elbow: new Vector3(...elbow),
  }));
  const wrist = new Vector3();
  const carried = new Vector3(...build.rifle);
  /** Tilts the rifle in his hands. `prone`: how far it has moved from the chest to in front of the face. */
  const slung = new Vector3(-0.24, 0.14, 0);
  const rung = new Vector3();
  /** `climb`: how far the rifle has gone to his back and the hands to the wall; `beat`: which hand is higher, -1 to 1. */
  const hold = (tilt: number, prone: number, climb: number, beat: number) => {
    rifle.position.lerpVectors(carried, PRONE_RIFLE, prone);
    rifle.rotation.z = tilt;
    arms.forEach((a, i) => {
      wrist.copy(heavyGun.visible ? a.heavyGrip : a.grip).applyQuaternion(rifle.quaternion).add(rifle.position);
      const side = i === 0 ? 1 : -1;
      if (climb > 0) wrist.lerp(rung.set(0.34, 0.5 + 0.17 * beat * side, 0.17 * side), climb);
      reach(a.upper, a.fore, a.hand, wrist, a.elbow);
    });
    if (climb === 0) return;
    rifle.position.lerp(slung, climb);
    rifle.rotation.z = MathUtils.lerp(tilt, 1.25, climb);
  };

  const flash = flasher(root);
  const hipHeight = hips.position.y;
  const legLength = legs[0]!.length;
  torso.rotation.order = head.rotation.order = root.rotation.order = 'YZX';

  let last: number | null = null;
  const at = { x: 0, z: 0 };
  const velocity = { x: 0, z: 0 };
  /** Where the chest and the hips point. The chest follows the aim; the hips stay behind until the feet step. */
  let chest = 0;
  let pelvis = 0;
  let backwards = false;
  let pivoting = false;
  let cycle = 0;
  let bank = 0;
  /** How much of each pose shows, 0 to 1. They fade into each other. */
  const w = { move: 0, crouch: 0, prone: 0, climb: 0, air: 0, down: 0, pivot: 0, ride: 0 };
  /** Height of the saddle, kept while he gets off. */
  let saddle = 0;
  let pitch = 0;
  return {
    root,
    flash: flash.hit,
    dispose: () => { disposeTree(root); body.traverse((o) => { if (o instanceof SkinnedMesh) { o.skeleton.dispose(); (o.material as MeshStandardMaterial).map?.dispose(); } }); },
    animate(p) {
      flash.tick();
      heavyGun.visible = p.weapon === 'heavy';
      plainGun.visible = !heavyGun.visible;
      const aim = root.rotation.y; // set by the engine; the body takes a moment to follow
      const first = last === null;
      const dt = first ? 0 : Math.min(0.1, Math.max(0, p.time - last!));
      last = p.time;
      const ease = (speed: number) => 1 - Math.exp(-speed * dt);
      if (first) chest = pelvis = aim;

      // The real speed over the ground sets the stride, so the feet don't slide.
      if (dt > 0) {
        const vx = (root.position.x - at.x) / dt;
        const vz = (root.position.z - at.z) / dt;
        const jumped = Math.hypot(vx, vz) > 14; // respawn
        velocity.x += ((jumped ? 0 : vx) - velocity.x) * ease(18);
        velocity.z += ((jumped ? 0 : vz) - velocity.z) * ease(18);
      }
      at.x = root.position.x; at.z = root.position.z;
      const speed = Math.hypot(velocity.x, velocity.z);
      const walking = p.moving && speed > 0.5 && !p.down && p.saddle === undefined;

      const turned = wrapAngle(aim - chest) * ease(16);
      chest = wrapAngle(chest + turned);
      const ahead = wrapAngle(aim - chest);
      bank += ((dt > 0 && walking ? MathUtils.clamp((turned / dt) * 0.03, -0.16, 0.16) : 0) - bank) * ease(8);

      // Direction of travel seen from the chest: 0 = forwards, positive = to his left.
      const travel = wrapAngle(Math.atan2(-velocity.z, velocity.x) - chest);
      if (walking) {
        if (Math.abs(travel) > (backwards ? 1.5 : 1.9)) backwards = true; else backwards = false;
        const side = MathUtils.clamp(backwards ? wrapAngle(travel + Math.PI) : travel, -0.95, 0.95);
        pelvis = wrapAngle(pelvis + wrapAngle(chest + side - pelvis) * ease(12));
        pivoting = false;
      } else if (p.airborne || p.down || p.prone || p.saddle !== undefined) {
        pelvis = wrapAngle(pelvis + wrapAngle(chest - pelvis) * ease(10));
      } else {
        // Standing: the feet stay planted while the chest turns, then step round.
        const behind = wrapAngle(chest - pelvis);
        if (Math.abs(behind) > 0.65) pivoting = true; else if (Math.abs(behind) < 0.06) pivoting = false;
        if (pivoting) pelvis = wrapAngle(pelvis + behind * ease(9));
      }
      const turn = MathUtils.clamp(wrapAngle(pelvis - chest), -1.1, 1.1);
      pelvis = wrapAngle(chest + turn);

      const fade = (key: keyof typeof w, on: boolean, rate: number) => { w[key] += ((on ? 1 : 0) - w[key]) * ease(rate); };
      fade('move', walking && !p.airborne, 14); fade('crouch', p.crouch && !p.airborne && !p.down, 13);
      fade('climb', p.climbing === true && !p.down, 14); fade('air', p.airborne && !p.climbing, 16); fade('down', p.down, 9); fade('pivot', pivoting, 14); fade('prone', p.prone && !p.airborne && !p.down, 8); fade('ride', p.saddle !== undefined, 14);
      if (p.saddle !== undefined) saddle = p.saddle;
      /** On his feet. Lying down, the body is one straight line and only the limbs move. */
      const up = 1 - w.prone;
      const twist = turn * up;

      // Fast: the foot is on the ground for a short part of the cycle. Slow: more than half of it.
      const contact = MathUtils.clamp(0.64 - 0.047 * speed, 0.27, 0.6);
      const reachOut = MathUtils.clamp(0.24 + 0.034 * speed, 0.26, 0.5) * (legLength / 0.8);
      if (walking) cycle = (cycle + (dt * speed * contact) / (2 * reachOut)) % 1;
      else if (pivoting) cycle = (cycle + dt * 2.4) % 1;
      const beat = Math.sin(root.position.y * 5.5); // hands and feet move with the height gained
      const kneel = w.crouch * (1 - w.move);
      const run = MathUtils.clamp((speed - 2.5) / 5, 0, 1) * w.move;

      const bounce = Math.cos(cycle * Math.PI * 4) * 0.022 * w.move * (1 - w.crouch * 0.6) * up;
      const low = MathUtils.lerp(0.05 * w.move, MathUtils.lerp(0.62, 0.4, w.move) * legLength, w.crouch) + 0.02 * w.pivot;
      const idle = 1 - Math.max(w.move, w.down);
      hips.position.y = hipHeight - low * (1 - w.down) * up + bounce + Math.sin(p.time * 2.2) * 0.004 * idle;
      hips.rotation.y = twist;

      const dirX = Math.cos(travel - twist);
      const dirZ = -Math.sin(travel - twist);
      legs.forEach((leg, i) => {
        const right = i === 1;
        const f = footfall((cycle + (right ? 0.5 : 0)) % 1, contact);
        const lift = (0.09 + 0.2 * run) * f.lift;
        // Standing, or down on the right knee, sitting on the heel.
        let x = MathUtils.lerp(right ? -0.04 : 0.05, right ? -0.2 : 0.3, kneel) * (legLength / 0.8);
        let y = kneel * (right ? 0.12 : 0);
        let z = (right ? 0.03 : -0.03) * (1 - w.down);
        let toe = kneel * (right ? -1.15 : 0);
        y += Math.max(0, Math.sin(cycle * Math.PI * 2 + (right ? Math.PI : 0))) * 0.09 * w.pivot;
        x = MathUtils.lerp(x, dirX * f.along * reachOut, w.move);
        z = MathUtils.lerp(z, dirZ * f.along * reachOut, w.move);
        y = MathUtils.lerp(y, lift + f.heel * 0.07, w.move);
        toe = MathUtils.lerp(toe, (-f.heel * 0.65 + f.toe * 0.3) * (backwards ? -0.3 : Math.max(0.2, dirX)), w.move);
        x = MathUtils.lerp(x, right ? -0.22 : 0.26, w.air); y = MathUtils.lerp(y, right ? 0.2 : 0.34, w.air); toe = MathUtils.lerp(toe, right ? -0.7 : -0.2, w.air);
        x = MathUtils.lerp(x, 0.24, w.climb); y = MathUtils.lerp(y, 0.26 + 0.17 * beat * (right ? -1 : 1), w.climb); toe = MathUtils.lerp(toe, 0.25, w.climb);
        x *= 1 - w.down; y *= 1 - w.down; toe *= 1 - w.down;
        // Crawling: the legs trail behind and draw up in turns, with the knee out to the side.
        const pull = (0.5 - 0.5 * Math.cos((cycle + (right ? 0.5 : 0)) * Math.PI * 2)) * w.move;
        x = MathUtils.lerp(x, 0, w.prone); y = MathUtils.lerp(y, (0.04 + 0.34 * pull) * legLength, w.prone);
        z = MathUtils.lerp(z, (right ? 1 : -1) * (0.1 + 0.1 * pull), w.prone); toe = MathUtils.lerp(toe, -1.35, w.prone);
        // Astride: knees forwards and out, feet hanging in front of the thighs of the T-Rex.
        x = MathUtils.lerp(x, RIDER_FOOT.x, w.ride); y = MathUtils.lerp(y, RIDER_FOOT.y * legLength, w.ride);
        z = MathUtils.lerp(z, (right ? 1 : -1) * RIDER_FOOT.z, w.ride); toe = MathUtils.lerp(toe, 0.15, w.ride);
        leg.place(x, y, z, toe, hips.position.y, w.ride * 0.5 * (right ? 1 : -1) + w.prone * (right ? 1 : -1));
      });

      pitch += (MathUtils.clamp(p.pitch ?? 0, -0.6, 0.6) * (1 - w.down) - pitch) * ease(18);
      const forwards = Math.cos(travel) * w.move;
      const lean = (-0.05 - 0.13 * run) * forwards - w.crouch * MathUtils.lerp(0.2, 0.34, w.move) + Math.sin(p.time * 2.2) * 0.012 * idle;
      torso.rotation.set(bank, -twist + Math.sin(cycle * Math.PI * 2) * 0.07 * w.move, (lean * up + pitch * MathUtils.lerp(0.65, 0.3, w.prone) + PRONE_ARCH * w.prone) * (1 - w.down));
      torso.rotation.x *= up;
      if (w.prone > 0) torso.rotation.y = MathUtils.lerp(torso.rotation.y, 0, w.prone);
      hold(MathUtils.lerp(-lean * 0.9 * (1 - w.down), Math.PI / 2 - PRONE_ARCH, w.prone), w.prone, w.climb < 0.01 ? 0 : w.climb, beat); // level, however much he leans
      // The eyes stay on the target, and get there before the body does.
      head.rotation.set(-bank, MathUtils.clamp(ahead, -0.7, 0.7), MathUtils.lerp(-torso.rotation.z * 0.9, 0.85, w.prone) + pitch * 0.7);

      root.rotation.y = chest;
      root.rotation.z = (Math.PI / 2) * (w.down - w.prone);
      // Lies on the ground, not through it; face down, his chest stays over the point he stood on.
      const back = PRONE_BACK * hipHeight * w.prone;
      const tilt = (Math.PI / 2) * w.prone;
      const lift = back * Math.cos(tilt); // half way down, sliding back along the tilted body would push the feet underground
      body.position.x = build.lying * w.down - PRONE_BELLY * w.prone - lift * Math.sin(tilt);
      body.position.y = lift * Math.cos(tilt) - back + (saddle + RIDER_HIPS - hipHeight) * w.ride;
    },
  };
}

/** One foot through a step. `u`: 0 to 1; it touches the ground until `contact`. `along`: 1 = in front, -1 = behind. */
export function footfall(u: number, contact: number): { along: number; lift: number; heel: number; toe: number } {
  if (u < contact) {
    const t = u / contact;
    return { along: 1 - 2 * t, lift: 0, heel: MathUtils.smoothstep(t, 0.55, 1), toe: 1 - MathUtils.smoothstep(t, 0, 0.2) };
  }
  const t = (u - contact) / (1 - contact);
  return { along: -Math.cos(t * Math.PI), lift: Math.sin(Math.PI * t ** 0.8), heel: 1 - MathUtils.smoothstep(t, 0.1, 0.7), toe: MathUtils.smoothstep(t, 0.6, 1) };
}

/** A leg that puts its foot where it is told. */
export function makeLeg(thigh: Object3D, shin: Object3D, foot: Object3D, hips: Vector3) {
  const rest = thigh.position.clone().add(shin.position).add(foot.position);
  const ground = hips.y + rest.y;
  const knee = new Vector3(1, 0, 0);
  const target = new Vector3();
  const sole = new Quaternion();
  const axis = new Vector3(0, 0, 1);
  return {
    length: shin.position.length() + foot.position.length(),
    /** Offsets from where the foot rests, in hip space; `toe`: tilt, negative = heel up; `splay`: knee to the side (-1 left, 1 right) instead of forwards. */
    place(x: number, y: number, z: number, toe: number, hipHeight: number, splay = 0): void {
      target.set(rest.x + x, ground + y - hipHeight, rest.z + z);
      knee.set(1 - Math.abs(splay), 0, splay);
      reach(thigh, shin, foot, target, knee);
      foot.quaternion.copy(thigh.quaternion).multiply(shin.quaternion).invert().multiply(sole.setFromAxisAngle(axis, toe));
    },
  };
}
