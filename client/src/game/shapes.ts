import { BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Euler, IcosahedronGeometry, Matrix4, Quaternion, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type V3 = readonly [number, number, number];
/** Paints a shape in one colour and puts it in place, ready for `bake`. */
function piece(geo: BufferGeometry, color: number, at: V3 = [0, 0, 0], turn: V3 = [0, 0, 0], size: V3 = [1, 1, 1]): BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...size)));
  const n = g.getAttribute('position').count;
  const c = new Color(color);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}
export const box = (w: number, h: number, d: number, color: number, at?: V3, turn?: V3) => piece(new BoxGeometry(w, h, d), color, at, turn);
export const cyl = (top: number, bottom: number, h: number, sides: number, color: number, at?: V3, turn?: V3, size?: V3) => piece(new CylinderGeometry(top, bottom, h, sides), color, at, turn, size);
export const cone = (r: number, h: number, sides: number, color: number, at?: V3, turn?: V3, size?: V3) => piece(new ConeGeometry(r, h, sides), color, at, turn, size);
export const ball = (r: number, detail: number, color: number, at?: V3, size?: V3, turn?: V3) => piece(new IcosahedronGeometry(r, detail), color, at, turn, size);
export const rock = (r: number, color: number, at?: V3, size?: V3, turn?: V3) => piece(new DodecahedronGeometry(r, 0), color, at, turn, size);
export const ring = (r: number, tube: number, color: number, at?: V3, turn?: V3, arc = Math.PI * 2) => piece(new TorusGeometry(r, tube, 6, 20, arc), color, at, turn);

/** Many painted pieces in one geometry: one draw call, however elaborate. Use a material with `vertexColors`. */
export function bake(...parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
}
