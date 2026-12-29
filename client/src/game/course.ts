import { BoxGeometry, CylinderGeometry, DoubleSide, Euler, Mesh, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import type { BoxStyles, Item, SceneKit } from './scenery';
import { wornBox } from './surfaces';

/** Walls to climb, the same in every world: they must be recognized at a glance. Call `finish` once they are all in place. */
export function climbingWalls({ surfaces, scatter }: { surfaces: SceneKit['surfaces']; scatter: (geo: BufferGeometry, m: Material, items: Item[]) => void }): { style: BoxStyles['log']; finish: () => void } {
  const wood = surfaces.material(0xa87842, { kind: 'wood', scale: 0.8, space: 'local' });
  const band = surfaces.material(0x6b4826, { kind: 'wood', scale: 1.3, space: 'local', worn: true });
  const rope = surfaces.material(0xc9a866, { kind: 'bark', scale: 2, space: 'world', small: true });
  const ropes: Item[] = [];
  const style: BoxStyles['log'] = (b, add) => {
    add(new BoxGeometry(b.w - 0.06, b.h, b.d - 0.02), wood, 0, b.h / 2, 0);
    add(wornBox(b.w + 0.1, 0.18, b.d), band, 0, b.h - 0.09, 0);
    for (let z = -b.d / 2 + 0.1; z <= b.d / 2; z += (b.d - 0.2) / 5) add(wornBox(b.w + 0.08, b.h, 0.2), band, 0, b.h / 2, z);
    const across = new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0));
    const thick = b.look === 'net' ? 0.028 : 0.045;
    const gap = b.look === 'net' ? 0.45 : 1.35;
    for (const side of [-1, 1]) {
      const x = b.x + side * (b.w / 2 + 0.07);
      for (let z = b.z - b.d / 2 + gap / 2; z < b.z + b.d / 2; z += gap) ropes.push({ p: new Vector3(x, b.h / 2, z), s: new Vector3(thick, b.h, thick) });
      if (b.look === 'net') for (let y = 0.3; y < b.h; y += gap) ropes.push({ p: new Vector3(x, y, b.z), s: new Vector3(thick, b.d, thick), q: across });
      else for (let z = b.z - b.d / 2 + gap / 2; z < b.z + b.d / 2; z += gap) for (let y = 0.5; y < b.h; y += 0.55) ropes.push({ p: new Vector3(x, y, z), s: new Vector3(thick * 2, 0.12, thick * 2) }); // knots
    }
  };
  return { style, finish: () => { if (ropes.length > 0) scatter(new CylinderGeometry(1, 1, 1, 6), rope, ropes); } };
}

/** Finish lines of the training stages: a banner between two posts, and a chequered strip. */
export function finishLines({ level, hw, scene, std }: Pick<SceneKit, 'level' | 'hw' | 'scene' | 'std'>): void {
  for (const { finishX } of level.zones) {
    if (finishX === undefined) continue;
    const white = std(0xf2efe4);
    const post = std(0x4b5a3c);
    const cloth = std(0xf2b01e, { side: DoubleSide });
    const put = (geo: BufferGeometry, m: Material, y: number, z: number, x = 0) => { const o = new Mesh(geo, m); o.position.set(finishX + x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); };
    for (const z of [-hw - 0.2, hw + 0.2]) put(new CylinderGeometry(0.1, 0.12, 5.2, 8), post, 2.6, z);
    put(new BoxGeometry(0.06, 0.8, hw * 2 + 0.4), cloth, 4.7, 0);
    for (let i = 0; i < 28; i++) put(new BoxGeometry(0.4, 0.02, 0.5), i % 2 ? white : post, 0.012, -hw + 0.25 + i * 0.5, i % 2 ? 0.2 : -0.2);
  }
}
