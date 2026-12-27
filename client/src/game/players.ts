import { Bone, DoubleSide, Group, MathUtils, MeshStandardMaterial, Quaternion, SkinnedMesh, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CHARACTERS, type CharacterId } from '@sgmo/shared';
import gilbertitoUrl from '../assets/gilbertito-boy.glb?url';
import soldierUrl from '../assets/soldier.glb?url';
import { SLOT_COLORS, disposeTree, flasher, humanoid, makeRifle, type Actor } from './models';

/** What differs between the two characters. Their skeletons have the same bones, but not the same proportions. */
interface Build {
  url: string;
  /** Rifle and wrists, in torso space. */
  rifle: [number, number, number];
  wristR: [number, number, number];
  wristL: [number, number, number];
  /** Height of his back when he lies on the ground. */
  lying: number;
  crouch: { drop: number; torso: number; thighL: number; shinL: number; footL: number; thighR: number; shinR: number; footR: number };
}
const BUILDS: Readonly<Record<CharacterId, Build>> = {
  // Gael Soldier (art/rig_soldier.py): down on the right knee, the boot of the back leg lies flat.
  gael: { url: soldierUrl, rifle: [0.43, 0.15, 0.12], wristR: [0.29, 0.06, 0.16], wristL: [0.36, 0.09, 0.02], lying: 0.13,
    crouch: { drop: 0.4, torso: 0, thighL: 1.5, shinL: -1.5, footL: 0, thighR: -0.05, shinR: -1.5, footR: -1.3 } },
  // Gilbertito Soldier (art/rig_gilbertito_boy.py): kneels like Gael.
  gilbertito: { url: gilbertitoUrl, rifle: [0.43, 0.15, 0.12], wristR: [0.29, 0.06, 0.16], wristL: [0.36, 0.09, 0.02], lying: 0.19,
    crouch: { drop: 0.42, torso: 0, thighL: 1.5, shinL: -1.5, footL: 0, thighR: -0.05, shinR: -1.5, footR: -1.3 } },
};
const loaded: Partial<Record<CharacterId, Group>> = {};

/** Downloads the character models. If one is missing (network error) the match still starts, with the simple figure in its place. */
export async function loadPlayers(): Promise<void> {
  await Promise.all(CHARACTERS.map(async (id) => {
    if (loaded[id]) return;
    try {
      const res = await fetch(BUILDS[id].url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { scene } = await new GLTFLoader().parseAsync(await res.arrayBuffer(), '');
      straighten(scene);
      loaded[id] = scene;
    } catch (e) { console.warn('[game] character model not available, using the simple figure', e); }
  }));
}

/** `slot` gives the vest colour, so two players with the same character can still be told apart. */
export function makePlayer(slot: number, character: CharacterId): Actor {
  const color = SLOT_COLORS[slot]!;
  const model = loaded[character];
  if (model) return makeSoldier(model, BUILDS[character], color);
  return humanoid({ suit: 0x4b5a3c, vest: color, skin: 0xd9a27a, accent: color, gun: true });
}

/** Blender bones point along the limb. Turns them all to the world axes without moving the body, so `rotation.z` swings any of them forward. */
function straighten(scene: Group): void {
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

/** A soldier with the vest in the player's colour. Faces +X, feet at y = 0. */
function makeSoldier(source: Group, build: Build, color: number): Actor {
  const root = new Group();
  const body = clone(source);
  root.add(body);
  body.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return;
    // Gael is painted by vertex and shaded flat; Gilbertito has a texture and smooth shading.
    const { name, map } = o.material as MeshStandardMaterial;
    o.material = new MeshStandardMaterial({ color: name === 'Team' ? color : 0xffffff, map, vertexColors: !map, roughness: 0.85, flatShading: !map, side: DoubleSide }); // the sleeves are open at the shoulder
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // its bounds are those of the resting pose
  });
  const bone = (name: string) => body.getObjectByName(name)!;
  const [hips, torso, head] = [bone('Hips'), bone('Spine'), bone('Head')];
  const [thighL, shinL, thighR, shinR] = [bone('LeftUpLeg'), bone('LeftLeg'), bone('RightUpLeg'), bone('RightLeg')];
  const [footL, footR] = [bone('LeftFoot'), bone('RightFoot')];
  const c = build.crouch;

  // The rifle hangs from the torso and both hands hold it, so the arms need no animation of their own.
  const rifle = makeRifle(color);
  rifle.position.set(...build.rifle);
  torso.add(rifle);
  reach(bone('RightArm'), bone('RightForeArm'), bone('RightHand'), new Vector3(...build.wristR), new Vector3(-0.3, -1, 0.7));
  reach(bone('LeftArm'), bone('LeftForeArm'), bone('LeftHand'), new Vector3(...build.wristL), new Vector3(-0.2, -0.6, -1));

  const flash = flasher(root);
  const hipHeight = hips.position.y;
  let lean = 0;
  return {
    root,
    flash: flash.hit,
    dispose: () => { disposeTree(root); body.traverse((o) => { if (o instanceof SkinnedMesh) { o.skeleton.dispose(); (o.material as MeshStandardMaterial).map?.dispose(); } }); },
    animate(p) {
      flash.tick();
      const phase = p.time * 13;
      const step = p.moving && !p.airborne;
      const turn = (o: Object3D, z: number) => { o.rotation.z += (z - o.rotation.z) * 0.4; };
      if (p.airborne) { turn(thighL, 1); turn(shinL, -1.2); turn(thighR, -0.25); turn(shinR, -0.8); }
      else if (p.crouch) {
        // When moving, both legs shuffle a little.
        const s = step ? Math.sin(phase) * 0.22 : 0;
        turn(thighL, c.thighL + s); turn(shinL, c.shinL - s); turn(thighR, c.thighR - s); turn(shinR, c.shinR);
      } else if (step) {
        // The knee folds while its leg travels forward and is nearly straight while it pushes.
        turn(thighL, Math.sin(phase) * 0.8 + 0.1); turn(shinL, -0.15 - Math.max(0, Math.cos(phase)) * 1.15);
        turn(thighR, -Math.sin(phase) * 0.8 + 0.1); turn(shinR, -0.15 - Math.max(0, -Math.cos(phase)) * 1.15);
      } else for (const o of [thighL, shinL, thighR, shinR]) turn(o, 0);

      const kneel = p.crouch && !p.airborne;
      turn(footL, kneel ? c.footL : 0);
      turn(footR, kneel ? c.footR : 0);
      const drop = kneel ? c.drop : 0;
      const bob = step ? Math.abs(Math.sin(phase)) * 0.05 - 0.03 : 0;
      hips.position.y += (hipHeight - drop + bob - hips.position.y) * 0.4;
      turn(torso, p.down ? 0 : kneel ? c.torso : step ? -0.14 : Math.sin(p.time * 2.5) * 0.012);
      head.rotation.z = -torso.rotation.z;
      lean += ((p.down ? Math.PI / 2 : 0) - lean) * 0.2;
      root.rotation.order = 'YZX';
      root.rotation.z = lean;
      body.position.x = MathUtils.mapLinear(lean, 0, Math.PI / 2, 0, build.lying); // lies on the ground, not through it
    },
  };
}
