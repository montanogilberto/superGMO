import {
  BufferAttribute, Color, ConeGeometry, CylinderGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Vector3,
  BoxGeometry, type BufferGeometry, type Material, type Scene,
} from 'three';
import { seededRandom, type Box, type Level } from '@sgmo/shared';
import { ContactMap } from './contact';
import { climbingWalls, finishLines } from './course';
import type { Graphics } from './graphics';
import { wornBox, type GroundSpec, type Surfaces } from './surfaces';

export interface Item { p: Vector3; s: Vector3; ry?: number; q?: Quaternion; tint?: number | Color }
type Add = (geo: BufferGeometry, m: Material, x: number, y: number, z: number) => Mesh;
/** How a world dresses each solid shape. What is drawn must fill the same volume players collide with. */
export type BoxStyles = Record<Exclude<Box['look'], 'ropes' | 'net' | 'step'>, (b: Box, add: Add) => void>;

const UP = new Vector3(0, 1, 0);

/** Everything a world module needs to build its scenery. The seed is fixed: both players see the same place. */
export class SceneKit {
  readonly scene: Scene;
  readonly level: Level;
  readonly graphics: Graphics;
  readonly surfaces: Surfaces;
  readonly contact: ContactMap;
  /** The near side draws from its own numbers, so everything else is the same with either camera. */
  readonly rand = (): number => this.source();
  private source: () => number;
  private readonly nearSource: () => number;
  readonly bothSides: boolean;
  /** Half the width of the path. */
  readonly hw: number;
  /** Runs every frame. */
  readonly moving: ((time: number) => void)[] = [];
  /** What `apply` can thin out: leaves by drawing fewer cards of each plant, props by drawing fewer of them. */
  readonly plants: InstancedMesh[] = [];
  private readonly props: { mesh: InstancedMesh; max: number }[] = [];
  private height: (x: number, z: number, out: number) => number = () => 0;

  constructor(scene: Scene, level: Level, graphics: Graphics, surfaces: Surfaces, seed: number, bothSides: boolean) {
    this.scene = scene; this.level = level; this.graphics = graphics; this.surfaces = surfaces;
    this.hw = level.halfWidth;
    this.contact = new ContactMap(graphics.sparse ? 4 : 7);
    this.source = seededRandom(seed);
    this.nearSource = seededRandom(seed + 4711);
    this.bothSides = bothSides;
  }

  /** Runs `make` for the far side (-1) and, if the camera can see it, also for the near side (1). */
  sides<T>(make: (side: 1 | -1) => T[]): T[] {
    const far = make(-1);
    if (!this.bothSides) return far;
    const before = this.source;
    this.source = this.nearSource;
    const near = make(1);
    this.source = before;
    return far.concat(near);
  }
  /** Things placed by hand on the far side, turned around to stand on the near side too. */
  across(items: Item[]): Item[] {
    if (!this.bothSides) return items;
    const half = new Quaternion().setFromAxisAngle(UP, Math.PI);
    return items.concat(items.map((i) => ({ ...i, p: i.p.clone().setZ(-i.p.z), ry: (i.ry ?? 0) + Math.PI, ...(i.q && { q: half.clone().multiply(i.q) }) })));
  }

  /** Flat colour, or painted pieces from `bake` with `painted`. */
  std(color: number, extra: object = {}): MeshStandardMaterial { return new MeshStandardMaterial({ color, roughness: 0.95, flatShading: true, ...extra }); }
  painted(extra: object = {}): MeshStandardMaterial { return this.std(0xffffff, { vertexColors: true, ...extra }); }
  glowing(color: number, strength = 1.6): MeshStandardMaterial { return this.std(color, { emissive: color, emissiveIntensity: strength }); }

  /** Height of the ground. Always flat where people walk. */
  groundY = (x: number, z: number): number => { const out = Math.max(0, Math.abs(z) - this.hw - 1); return out > 0 ? this.height(x, z, out) : 0; };

  /** The ground. `out` is the distance to the path. `strip`: draw only that far to each side. */
  terrain(o: { material: Material; color: (x: number, z: number, out: number) => Color; height?: (x: number, z: number, out: number) => number; strip?: number }): Mesh {
    if (o.height) this.height = o.height;
    const { length } = this.level;
    const geo = new PlaneGeometry(length + (o.strip ? 24 : 90), o.strip ? o.strip * 2 : 90, 150, o.strip ? 16 : 60);
    geo.rotateX(-Math.PI / 2);
    geo.translate(length / 2, 0, o.strip ? 0 : -8);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i); const z = pos.getZ(i);
      pos.setY(i, this.groundY(x, z));
      o.color(x, z, Math.max(0, Math.abs(z) - this.hw - 1)).toArray(colors, i * 3);
    }
    geo.setAttribute('color', new BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const floor = new Mesh(geo, o.material);
    floor.receiveShadow = true;
    this.scene.add(floor);
    return floor;
  }

  /** Terrain with two surfaces that melt into each other. */
  ground(o: GroundSpec, more: { height?: (x: number, z: number, out: number) => number; strip?: number } = {}): Mesh {
    const [path, side, far] = [o.path.color, o.side.color, o.far].map((c) => new Color(c)) as [Color, Color, Color];
    return this.terrain({
      ...more, material: this.surfaces.terrain(o, this.hw),
      color: (x, z, out) => side.clone().lerp(far, Math.min(1, out / 10)).lerp(path, Math.min(1, 1.7 * Math.max(0, 1 - Math.abs(z + Math.sin(x * 0.12) * o.wind) / o.width))),
    });
  }

  scatter(geo: BufferGeometry, material: Material, items: Item[], shadow = true): InstancedMesh {
    const mesh = new InstancedMesh(geo, material, items.length);
    const m = new Matrix4();
    const q = new Quaternion();
    items.forEach((it, i) => {
      mesh.setMatrixAt(i, m.compose(it.p, it.q ?? q.setFromAxisAngle(UP, it.ry ?? 0), it.s));
      // Always a colour, even plain white: meshes without one would need a shader of their own.
      mesh.setColorAt(i, it.tint instanceof Color ? it.tint : new Color(1, 1, 1).multiplyScalar(it.tint ?? 1));
    });
    mesh.castShadow = shadow && this.graphics.shadowMap > 0;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  /** Small things that the graphics settings may thin out. */
  strewn(geo: BufferGeometry, m: Material, items: Item[], shadow = false): void { this.props.push({ mesh: this.scatter(geo, m, items, shadow), max: items.length }); }

  /** A number of things, halved on weak devices. */
  count(n: number): number { return this.graphics.sparse ? Math.ceil(n / 2) : n; }

  /** Positions behind the path, denser close to it. */
  behind(n: number, make: (x: number, z: number, y: number) => Item, { from = 2.5, depth = 30, crowd = 1.6 } = {}): Item[] {
    return this.sides((side) => Array.from({ length: this.count(n) }, () => { const x = -20 + this.rand() * (this.level.length + 50); const z = side * (this.hw + from + this.rand() ** crowd * (side > 0 ? Math.min(depth, 24) : depth)); return make(x, z, this.groundY(x, z)); }));
  }
  /** Between the path and the camera: keep it low, so nothing hides the fight. */
  front(n: number, make: (x: number, z: number, y: number) => Item, { from = 1.6, depth = 6 } = {}): Item[] {
    return Array.from({ length: this.count(n) }, () => { const x = -14 + this.rand() * (this.level.length + 28); const z = this.hw + from + this.rand() * depth; return make(x, z, this.groundY(x, z)); });
  }
  /** On both sides of the path, outside where people walk and never on a solid box. */
  verge(n: number, from: number, to: number, make: (x: number, z: number, y: number) => Item): Item[] {
    const out: Item[] = [];
    while (out.length < n) {
      const x = -14 + this.rand() * (this.level.length + 28);
      const z = (this.rand() < 0.5 ? -1 : 1) * (from + this.rand() ** 1.5 * (to - from));
      if (!this.inBox(x, z)) out.push(make(x, z, this.groundY(x, z)));
    }
    return out;
  }
  inBox(x: number, z: number): boolean { return this.level.boxes.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.15 && Math.abs(z - b.z) < b.d / 2 + 0.15); }

  item(x: number, y: number, z: number, s: number | Vector3, tint?: number | Color, lean = 0): Item {
    const turn = this.rand() * Math.PI * 2;
    const q = lean ? new Quaternion().setFromEuler(new Euler((this.rand() - 0.5) * lean, turn, (this.rand() - 0.5) * lean)) : undefined;
    return { p: new Vector3(x, y, z), s: typeof s === 'number' ? new Vector3(s, s, s) : s, ry: turn, ...(q && { q }), ...(tint !== undefined && { tint }) };
  }

  /** One of a kind, every `every` units along the back of the path. */
  landmarks(geo: BufferGeometry, material: Material, every: number, z: number, o: { offset?: number; ry?: number; sway?: number; farOnly?: boolean } = {}): Mesh[] {
    const row = (side: 1 | -1): Mesh[] => {
      const out: Mesh[] = [];
      for (let x = o.offset ?? every / 2; x < this.level.length + 10; x += every) {
        const m = new Mesh(geo, material);
        m.position.set(x + (this.rand() - 0.5) * every * 0.25, this.groundY(x, -side * z), -side * z);
        m.rotation.y = (side > 0 ? Math.PI : 0) + (o.ry ?? 0) + (this.rand() - 0.5) * (o.sway ?? 0.4);
        m.castShadow = m.receiveShadow = true;
        this.scene.add(m);
        out.push(m);
      }
      return out;
    };
    return o.farOnly ? row(-1) : this.sides(row);
  }

  /** Shapes on the horizon, never fogged. */
  mountains(color: number, { sides = 5, min = 26, more = 24, wide = 16, shade = 0.08 } = {}): void {
    for (let i = 0; i < 16; i++) {
      const h = min + this.rand() * more;
      const m = new Mesh(new ConeGeometry(wide + this.rand() * wide * 0.75, h, sides), new MeshBasicMaterial({ color: new Color(color).offsetHSL(0, 0, this.rand() * shade), fog: false }));
      m.position.set(-50 + i * 17, h / 2 - 10, -92 - this.rand() * 25);
      m.rotation.y = this.rand() * 3;
      this.scene.add(m);
    }
  }

  /** Dresses the volumes the simulation collides with, and marks the finish lines. */
  boxes(styles: BoxStyles): void {
    const walls = this.level.boxes.some((b) => b.climb) ? climbingWalls({ surfaces: this.surfaces, scatter: (geo, m, items) => { this.scatter(geo, m, items); } }) : null;
    for (const b of this.level.boxes) {
      this.contact.add(b.x, b.z, b.w / 2 - 0.05, b.d / 2 - 0.05, false, 0.45 + b.h * 0.35, 0.85);
      const g = new Group();
      g.position.set(b.x, 0, b.z);
      const style = b.look === 'ropes' || b.look === 'net' ? walls!.style : styles[b.look === 'step' ? 'ruin' : b.look];
      style(b, (geo, m, x, y, z) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; });
      this.scene.add(g);
    }
    walls?.finish();
    finishLines(this);
  }

  apply({ foliage, props }: Graphics): void {
    for (const mesh of this.plants) {
      const quads = mesh.geometry.index!.count / 6;
      mesh.visible = foliage.on && foliage.intensity > 0;
      mesh.geometry.setDrawRange(0, Math.ceil(quads * Math.min(1, foliage.intensity)) * 6);
    }
    for (const { mesh, max } of this.props) mesh.count = props.on ? Math.floor(max * Math.min(1, props.intensity)) : 0;
  }
}

/** Ready-made ways to fill a box. Worlds mix them and add their own details. */
export const dress = {
  /** Case with trims on its edges. */
  crate: (main: Material, trim: Material): BoxStyles['crate'] => (b, add) => {
    add(new BoxGeometry(b.w - 0.08, b.h - 0.04, b.d - 0.08), main, 0, b.h / 2, 0);
    for (const s of [-1, 1]) { add(wornBox(b.w, 0.14, b.d), trim, 0, b.h / 2 + s * (b.h / 2 - 0.07), 0); add(wornBox(0.16, b.h, b.d + 0.02), trim, s * (b.w / 2 - 0.08), b.h / 2, 0); }
  },
  /** Solid block with a different top. */
  slab: (main: Material, top: Material, lid = 0.16): BoxStyles['ruin'] => (b, add) => {
    add(new BoxGeometry(b.w, b.h - lid + 0.01, b.d), main, 0, (b.h - lid) / 2, 0);
    add(new BoxGeometry(b.w + 0.16, lid, b.d + 0.16), top, 0, b.h - lid / 2, 0);
  },
  /** Lying cylinder, as wide as the box players stand on, so nobody floats beside it. */
  roll: (m: Material, sides = 14): BoxStyles['log'] => (b, add) => {
    const along = b.w >= b.d;
    const geo = new CylinderGeometry(b.h / 2, b.h / 2, Math.max(b.w, b.d), sides);
    if (along) geo.scale(1, 1, b.d / b.h); else geo.scale(b.w / b.h, 1, 1);
    const o = add(geo, m, 0, b.h / 2, 0);
    if (along) o.rotation.z = Math.PI / 2; else o.rotation.x = Math.PI / 2;
  },
  /** Low wall, wider at the foot. */
  barrier: (m: Material, top: Material): BoxStyles['log'] => (b, add) => {
    add(new BoxGeometry(b.w, b.h * 0.45, b.d), m, 0, b.h * 0.225, 0);
    add(new BoxGeometry(b.w - (b.w < b.d ? 0.3 : 0), b.h * 0.55, b.d - (b.w < b.d ? 0 : 0.3)), m, 0, b.h * 0.72, 0);
    add(new BoxGeometry(b.w - (b.w < b.d ? 0.24 : 0), 0.08, b.d - (b.w < b.d ? 0 : 0.24)), top, 0, b.h - 0.04, 0);
  },
};
