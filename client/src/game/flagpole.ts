import { BoxGeometry, CanvasTexture, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace } from 'three';
import { FLAG, type Box } from '@sgmo/shared';
import type { BoxStyles, SceneKit } from './scenery';

/** Where the cloth hangs before anyone takes it, and where it ends. */
const CLOTH = { top: FLAG.pole - 0.85, low: 1.5, w: 2.2, h: 1.3 };
function clothTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 152;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2b01e'; g.fillRect(0, 0, 256, 152);
  g.fillStyle = '#1f4d2c'; g.fillRect(0, 0, 256, 16); g.fillRect(0, 136, 256, 16);
  g.font = '900 78px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('GMO', 128, 80);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface Flagpole { /** `taken`: someone has the flag, so it comes down the pole. */ update(time: number, dt: number, taken: boolean): void }

/** The end of every level: a flagpole, and behind it a small fort nobody can reach, in the stone of each world. */
export function buildFlagpole(kit: SceneKit, block: BoxStyles['ruin']): Flagpole {
  const { level, contact, scene } = kit;
  const flag = new Group();
  flag.position.x = level.flagX;
  const put = (m: Mesh, x: number, y: number, z = 0) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; flag.add(m); return m; };
  const metal = kit.std(0xd8dde0, { metalness: 0.5, roughness: 0.4, flatShading: false });
  const gold = kit.std(0xf2b01e, { metalness: 0.6, roughness: 0.35, flatShading: false });
  put(new Mesh(new CylinderGeometry(0.07, 0.09, FLAG.pole, 12), metal), 0, FLAG.pole / 2);
  put(new Mesh(new SphereGeometry(0.2, 16, 12), gold), 0, FLAG.pole + 0.12);
  put(new Mesh(new CylinderGeometry(0.5, 0.6, 0.12, 16), metal), 0, 0.06);

  const fort = 6.5;
  const solid = (x: number, z: number, w: number, d: number, h: number) => {
    const g = new Group();
    g.position.set(x, 0, z);
    const b: Box = { x: level.flagX + x, z, w, d, h, look: 'ruin' };
    block(b, (geo, m, bx, by, bz) => { const o = new Mesh(geo, m); o.position.set(bx, by, bz); o.castShadow = o.receiveShadow = true; g.add(o); return o; });
    flag.add(g);
  };
  solid(fort, 0, 4, 7, 3.4);
  for (const z of [-3.6, 3.6]) solid(fort - 1.4, z, 1.8, 1.8, 5.2);
  put(new Mesh(new BoxGeometry(0.1, 2.2, 1.6), kit.std(0x2b2f2c)), fort - 2.02, 1.1);
  contact.add(level.flagX, 0, 0.6, 0.6, true, 0.6, 0.8);
  contact.add(level.flagX + fort, 0, 2, 3.5, false, 1.4, 0.85);

  const cloth = put(new Mesh(new PlaneGeometry(CLOTH.w, CLOTH.h, 14, 1).translate(CLOTH.w / 2 + 0.07, 0, 0), new MeshStandardMaterial({ map: clothTexture(), roughness: 0.8, side: DoubleSide })), 0, CLOTH.top);
  cloth.rotation.y = -0.6; // seen from the side and from behind the player
  const p = cloth.geometry.getAttribute('position');
  const rest = Float32Array.from(p.array);
  scene.add(flag);

  return {
    update(time, dt, taken) {
      cloth.position.y = taken ? Math.max(CLOTH.low, cloth.position.y - FLAG.slide * dt) : CLOTH.top;
      for (let i = 0; i < p.count; i++) { const x = rest[i * 3]!; p.setZ(i, Math.sin(x * 3.2 - time * 6) * 0.13 * (x / CLOTH.w)); }
      p.needsUpdate = true;
      cloth.geometry.computeVertexNormals();
    },
  };
}
