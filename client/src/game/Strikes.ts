import { CircleGeometry, Color, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, RingGeometry, type Scene } from 'three';
import type { Fx } from '@sgmo/shared';

type Blast = Extract<Fx, { t: 'blast' }>;
interface Mark { b: Blast; age: number; disc: Mesh<CircleGeometry, MeshBasicMaterial>; ring: Mesh<RingGeometry, MeshBasicMaterial>; shell: Mesh }

const DISC = new CircleGeometry(1, 36);
const RING = new RingGeometry(0.92, 1, 40);
const SHELL = new IcosahedronGeometry(0.32, 0);
for (const g of [DISC, RING]) g.rotateX(-Math.PI / 2);

/** Marks where something is about to fall, shows it falling, and reports when it lands. */
export class Strikes {
  private marks: Mark[] = [];
  private readonly scene: Scene;
  private readonly color: Color;
  private readonly land: (x: number, z: number, r: number) => void;
  constructor(scene: Scene, color: number, land: (x: number, z: number, r: number) => void) { this.scene = scene; this.color = new Color(color); this.land = land; }

  add(b: Blast): void {
    const flat = (opacity: number) => new MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity, depthWrite: false });
    const disc = new Mesh(DISC, flat(0.28));
    const ring = new Mesh(RING, flat(0.9));
    const shell = new Mesh(SHELL, new MeshStandardMaterial({ color: this.color, emissive: this.color, emissiveIntensity: 1.2, flatShading: true }));
    disc.position.set(b.x, 0.05, b.z);
    ring.position.set(b.x, 0.055, b.z);
    ring.scale.setScalar(b.r);
    this.scene.add(disc, ring, shell);
    this.marks.push({ b, age: 0, disc, ring, shell });
  }

  /** `dt` is 0 while the match is paused. */
  update(dt: number): void {
    this.marks = this.marks.filter((m) => {
      m.age += dt;
      const k = Math.min(1, m.age / m.b.delay);
      m.disc.scale.setScalar(Math.max(0.01, m.b.r * k));
      m.ring.material.opacity = 0.55 + 0.45 * Math.sin(m.age * (10 + k * 22));
      const fall = Math.min(1, Math.max(0, (k - 0.45) / 0.55));
      m.shell.visible = fall > 0;
      m.shell.position.set(m.b.x + (1 - fall) * 4, 0.3 + (1 - fall) * 14, m.b.z - (1 - fall) * 3);
      m.shell.rotation.set(m.age * 9, m.age * 7, 0);
      if (k < 1) return true;
      this.scene.remove(m.disc, m.ring, m.shell);
      m.disc.material.dispose(); m.ring.material.dispose(); (m.shell.material as MeshStandardMaterial).dispose();
      this.land(m.b.x, m.b.z, m.b.r);
      return false;
    });
  }
}
