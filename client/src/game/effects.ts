import {
  AdditiveBlending, BoxGeometry, Color, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, SphereGeometry, Vector3, type Scene,
} from 'three';
import type { Fx } from '@sgmo/shared';
import { SLOT_COLORS } from './models';

type Shot = Extract<Fx, { t: 'shot' }>;
interface Tracer { id: number | null; x: number; y: number; z: number; vx: number; vy: number; vz: number; ttl: number; color: number; size: number; born: number }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; color: Color }
interface Blast { mesh: Mesh; age: number; dur: number; from: number; to: number }

const MAX_TRACERS = 160;
const MAX_BITS = 360;
const X = new Vector3(1, 0, 0);
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** Bullets, sparks, explosions and shockwaves. Purely visual: hits are decided by the server. */
export class Effects {
  private tracers: Tracer[] = [];
  private bits: Bit[] = [];
  private blasts: Blast[] = [];
  private readonly tracerMesh: InstancedMesh;
  private readonly bitMesh: InstancedMesh;
  private readonly scene: Scene;
  shake = 0;

  constructor(scene: Scene) {
    this.scene = scene;
    const make = (n: number) => {
      const m = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ blending: AdditiveBlending, transparent: true, depthWrite: false }), n);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
      for (let i = 0; i < n; i++) { m.setMatrixAt(i, HIDDEN); m.setColorAt(i, new Color(1, 1, 1)); }
      scene.add(m);
      return m;
    };
    this.tracerMesh = make(MAX_TRACERS);
    this.bitMesh = make(MAX_BITS);
  }

  /** Draws the local player's shot at once; `confirmShot` later ties it to the server's projectile. */
  predictShot(s: Omit<Shot, 't' | 'id'>): void { this.addTracer({ ...s, t: 'shot', id: -1 }, null); }

  confirmShot(s: Shot): void {
    const t = this.tracers.find((x) => x.id === null && x.color === SLOT_COLORS[s.owner]);
    if (t) { t.id = s.id; t.vx = s.vx; t.vy = s.vy; t.vz = s.vz; } else this.addTracer(s, s.id);
  }

  addTracer(s: Shot, id: number | null = s.id): void {
    if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
    this.tracers.push({
      id, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, ttl: s.ttl, born: performance.now(),
      color: s.owner >= 0 ? SLOT_COLORS[s.owner]! : 0xff9a3c, size: s.w === 'laser' ? 2.2 : s.w === 'enemy' ? 0.32 : 0.8,
    });
    this.burst(s.x, s.y, s.z, 3, 2.5, 0xfff0b0, 0.1);
  }

  endShot(id: number, x: number, y: number, z: number, hit: 'enemy' | 'player' | 'wall'): void {
    const i = this.tracers.findIndex((t) => t.id === id);
    if (i >= 0) this.tracers.splice(i, 1);
    this.burst(x, y, z, hit === 'wall' ? 4 : 7, 5, hit === 'player' ? 0xff4040 : 0xffd27a, 0.25);
  }

  burst(x: number, y: number, z: number, n: number, speed: number, color: number, life: number, size = 0.12): void {
    const c = new Color(color);
    for (let i = 0; i < n; i++) {
      if (this.bits.length >= MAX_BITS) this.bits.shift();
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 0.6;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.bits.push({ x, y, z, vx: Math.cos(a) * v, vy: u * v, vz: Math.sin(a) * v, life, max: life, size, color: c });
    }
  }

  explode(x: number, y: number, z: number, size: number): void {
    this.blast(new Mesh(new SphereGeometry(1, 14, 10), new MeshBasicMaterial({ color: 0xffb347, transparent: true, blending: AdditiveBlending, depthWrite: false })), x, y, z, 0.35, size * 0.3, size);
    this.burst(x, y, z, Math.round(14 + size * 10), 4 + size * 2.2, 0xff8a30, 0.7, 0.16 + size * 0.04);
    this.shake = Math.min(1, this.shake + size * 0.12);
  }

  shockwave(x: number, z: number, speed: number, max: number): void {
    const m = new Mesh(new RingGeometry(0.93, 1, 64), new MeshBasicMaterial({ color: 0xff6a2a, transparent: true, depthWrite: false, side: 2 }));
    m.rotation.x = -Math.PI / 2;
    this.blast(m, x, 0.18, z, (max - 1.5) / speed, 1.5, max);
    this.shake = Math.min(1, this.shake + 0.5);
  }

  private blast(mesh: Mesh, x: number, y: number, z: number, dur: number, from: number, to: number): void {
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(from);
    this.scene.add(mesh);
    this.blasts.push({ mesh, age: 0, dur, from, to });
  }

  update(dt: number, paused: boolean): void {
    const m = new Matrix4();
    const q = new Quaternion();
    const p = new Vector3();
    const s = new Vector3();
    const d = new Vector3();
    const step = paused ? 0 : dt;
    // A predicted shot the server never confirmed (e.g. it was still cooling down) fades quickly.
    this.tracers = this.tracers.filter((t) => { t.ttl -= step; return t.ttl > 0 && t.y > -0.2 && !(t.id === null && performance.now() - t.born > 600); });
    for (let i = 0; i < MAX_TRACERS; i++) {
      const t = this.tracers[i];
      if (!t) { this.tracerMesh.setMatrixAt(i, HIDDEN); continue; }
      t.x += t.vx * step; t.y += t.vy * step; t.z += t.vz * step;
      q.setFromUnitVectors(X, d.set(t.vx, t.vy, t.vz).normalize());
      const w = t.size === 0.32 ? 0.32 : 0.1;
      this.tracerMesh.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q, s.set(t.size, w, w)));
      this.tracerMesh.setColorAt(i, new Color(t.color).lerp(new Color(0xffffff), 0.35));
    }
    this.bits = this.bits.filter((b) => (b.life -= dt) > 0);
    q.identity();
    for (let i = 0; i < MAX_BITS; i++) {
      const b = this.bits[i];
      if (!b) { this.bitMesh.setMatrixAt(i, HIDDEN); continue; }
      b.vy -= 12 * dt;
      b.x += b.vx * dt; b.y = Math.max(0.03, b.y + b.vy * dt); b.z += b.vz * dt;
      this.bitMesh.setMatrixAt(i, m.compose(p.set(b.x, b.y, b.z), q, s.setScalar(b.size * (b.life / b.max))));
      this.bitMesh.setColorAt(i, b.color);
    }
    for (const mesh of [this.tracerMesh, this.bitMesh]) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }

    this.blasts = this.blasts.filter((b) => {
      b.age += b.dur > 1 ? step : dt; // shockwaves freeze with the game
      const k = b.age / b.dur;
      if (k >= 1) { this.scene.remove(b.mesh); b.mesh.geometry.dispose(); (b.mesh.material as MeshBasicMaterial).dispose(); return false; }
      b.mesh.scale.setScalar(b.from + (b.to - b.from) * (b.dur > 1 ? k : 1 - (1 - k) ** 3));
      (b.mesh.material as MeshBasicMaterial).opacity = b.dur > 1 ? 0.9 * (1 - k * 0.6) : 1 - k;
      return true;
    });
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }
}
