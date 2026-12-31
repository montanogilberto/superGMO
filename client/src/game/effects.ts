import { Color, Mesh, MeshBasicMaterial, PointLight, RingGeometry, type Scene } from 'three';
import type { Fx } from '@sgmo/shared';
import type { Graphics } from './graphics';
import { SLOT_COLORS } from './models';
import { Sprites } from './sprites';

type Shot = Extract<Fx, { t: 'shot' }>;
interface Tracer { id: number | null; x: number; y: number; z: number; vx: number; vy: number; vz: number; ttl: number; owner: number; wide: number; size: number; born: number; /** Drawn this far from its path, less and less as it ages. */ age: number; offX: number; offY: number; offZ: number }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; color: Color }
interface Blast { mesh: Mesh; age: number; dur: number; from: number; to: number }
/** Fire or smoke. `wait`: seconds before it shows. */
interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; wait: number; age: number; life: number; size: number; seed: number; smoke: boolean }
/** A short burst of light: muzzle or explosion. */
interface Spot { x: number; y: number; z: number; age: number; life: number; size: number; color: Color }

const MAX_TRACERS = 160;
const MAX_BITS = 360;
const MAX_PUFFS = 120;
const MAX_SPOTS = 40;
/** Linear colours above 1 stay bright through tone mapping. */
const hot = (hex: number, k: number) => new Color(hex).multiplyScalar(k);
const SHOT = SLOT_COLORS.map((c) => hot(c, 1.3));
/** Seconds a shot takes to go from where it is seen to come out to its real path. */
const JOIN = 0.35;
/** Of each shot as it is drawn, if not the usual ones. */
const LENGTH: Partial<Record<Shot['w'], number>> = { laser: 2.2, cannon: 1.3, enemy: 0.32, plasma: 1, rail: 4, storm: 1.6, omega: 1.8 };
const WIDTH: Partial<Record<Shot['w'], number>> = { cannon: 0.62, plasma: 0.42, rail: 0.36, storm: 0.38, omega: 0.75 };
const ENEMY_SHOT = hot(0xff7010, 1.1);
const MUZZLE = hot(0xffc060, 0.8);
const BLAST = hot(0xff9a40, 0.9);
const FIRE = [hot(0xffc850, 1.7), hot(0xff7a18, 1.15), hot(0x7a2408, 0.5)];
const SMOKE = new Color(0x6b6058);

/** Bullets, sparks, explosions and shockwaves. Purely visual: hits are decided by the server. */
export class Effects {
  private tracers: Tracer[] = [];
  private bits: Bit[] = [];
  private blasts: Blast[] = [];
  private puffs: Puff[] = [];
  private spots: Spot[] = [];
  private readonly light: Sprites;
  private readonly smoke: Sprites;
  /** Always in the scene, because adding a light would rebuild every shader. */
  private readonly lamps: { light: PointLight; age: number; peak: number }[];
  private readonly scene: Scene;
  /** How much fire and smoke; 0 = only a flash and sparks. */
  private fire = 1;
  private lampPower = 1;
  private readonly shade = new Color();
  shake = 0;

  constructor(scene: Scene, lamps: number) {
    this.scene = scene;
    this.smoke = new Sprites(scene, MAX_PUFFS, false);
    this.light = new Sprites(scene, MAX_TRACERS + MAX_BITS + MAX_SPOTS, true);
    this.lamps = Array.from({ length: lamps }, () => { const light = new PointLight(0xffa050, 0, 14, 1.6); scene.add(light); return { light, age: 1, peak: 0 }; });
  }

  apply({ glow, explosions, flashLights }: Graphics): void {
    this.light.halo = glow.on ? glow.intensity : 0;
    this.fire = explosions.on ? explosions.intensity : 0;
    this.lampPower = flashLights.intensity;
    for (const l of this.lamps) l.light.visible = flashLights.on;
  }

  /** Draws the local player's shot at once; `confirmShot` later ties it to the server's projectile. */
  predictShot(s: Omit<Shot, 't' | 'id'>, from?: { x: number; y: number; z: number }): void { this.addTracer({ ...s, t: 'shot', id: -1 }, null, from); }

  confirmShot(s: Shot): void {
    const t = this.tracers.find((x) => x.id === null && x.owner === s.owner);
    if (t) { t.id = s.id; t.vx = s.vx; t.vy = s.vy; t.vz = s.vz; } else this.addTracer(s, s.id);
  }

  /** `from`: where it is seen to come out, if not exactly where it starts. It joins its real path at once. */
  addTracer(s: Shot, id: number | null = s.id, from: { x: number; y: number; z: number } = s): void {
    if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
    this.tracers.push({
      id, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, ttl: s.ttl, born: performance.now(),
      owner: s.owner, wide: WIDTH[s.w] ?? 0.3, size: LENGTH[s.w] ?? 0.8,
      age: 0, offX: from.x - s.x, offY: from.y - s.y, offZ: from.z - s.z,
    });
    this.burst(from.x, from.y, from.z, 3, 2.5, 0xfff0b0, 0.1);
    this.spot(from.x, from.y, from.z, s.w === 'cannon' ? 0.1 : 0.06, s.w === 'cannon' ? 1.1 : 0.4, MUZZLE);
    if (s.w === 'cannon') for (let i = Math.round(3 * this.fire); i > 0; i--) this.puff(from.x, from.y, from.z, 0.7, true);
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

  private spot(x: number, y: number, z: number, life: number, size: number, color: Color): void {
    if (this.spots.length >= MAX_SPOTS) this.spots.shift();
    this.spots.push({ x, y, z, age: 0, life, size, color });
  }

  private puff(x: number, y: number, z: number, size: number, smoke: boolean): void {
    if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
    const a = Math.random() * Math.PI * 2; const out = Math.random() * size * 0.35; const up = Math.random() - 0.35;
    const v = size * (smoke ? 0.35 : 1.1);
    this.puffs.push({
      x: x + Math.cos(a) * out, y: Math.max(0.3, y + up * size * 0.4), z: z + Math.sin(a) * out, vx: Math.cos(a) * v, vy: smoke ? 0.9 + Math.random() * 0.6 : up * v + 0.6, vz: Math.sin(a) * v,
      wait: smoke ? 0.1 + Math.random() * 0.12 : Math.random() * 0.06, age: 0, life: smoke ? 0.8 + Math.random() * 0.5 : 0.3 + Math.random() * 0.25, size: size * (smoke ? 0.5 : 0.42) * (0.8 + Math.random() * 0.5), seed: 1 + Math.random() * 90, smoke,
    });
  }

  explode(x: number, y: number, z: number, size: number): void {
    this.spot(x, y, z, 0.3, size * 1.25, BLAST);
    for (let i = Math.round((7 + size * 2) * this.fire); i > 0; i--) this.puff(x, y, z, size, false);
    for (let i = Math.round((3 + size) * this.fire); i > 0; i--) this.puff(x, y, z, size, true);
    this.burst(x, y, z, Math.round(14 + size * 10), 4 + size * 2.2, 0xff8a30, 0.7, 0.16 + size * 0.04);
    const lamp = this.lamps.reduce<typeof this.lamps[number] | null>((old, l) => (!old || l.age > old.age ? l : old), null);
    if (lamp) { lamp.age = 0; lamp.peak = 26 + size * 16; lamp.light.position.set(x, y + 0.8, z); }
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
    const step = paused ? 0 : dt;
    // A predicted shot the server never confirmed (e.g. it was still cooling down) fades quickly.
    this.tracers = this.tracers.filter((t) => { t.ttl -= step; return t.ttl > 0 && t.y > -0.2 && !(t.id === null && performance.now() - t.born > 600); });
    this.light.begin();
    this.smoke.begin();
    for (const t of this.tracers) {
      t.x += t.vx * step; t.y += t.vy * step; t.z += t.vz * step;
      t.age += step;
      const off = Math.max(0, 1 - t.age / JOIN) ** 2;
      if (t.owner < 0) { this.light.put(t.x + t.offX * off, t.y + t.offY * off, t.z + t.offZ * off, 0.5, ENEMY_SHOT, 1, -0.4); continue; }
      const k = t.size / 2 / Math.hypot(t.vx, t.vy, t.vz);
      this.light.put(t.x + t.offX * off, t.y + t.offY * off, t.z + t.offZ * off, t.wide, SHOT[t.owner]!, 1, -0.24, t.vx * k, t.vy * k, t.vz * k);
    }
    this.bits = this.bits.filter((b) => (b.life -= dt) > 0);
    for (const b of this.bits) {
      b.vy -= 12 * dt;
      b.x += b.vx * dt; b.y = Math.max(0.03, b.y + b.vy * dt); b.z += b.vz * dt;
      this.light.put(b.x, b.y, b.z, b.size * 0.75 * (b.life / b.max), b.color, 1, -0.5, b.vx * 0.015, b.vy * 0.015, b.vz * 0.015);
    }
    this.spots = this.spots.filter((f) => (f.age += dt) < f.life);
    for (const f of this.spots) { const k = f.age / f.life; this.light.put(f.x, f.y, f.z, f.size * (0.7 + 0.3 * k), f.color, 1 - k, -0.3); }
    this.puffs = this.puffs.filter((f) => f.wait > 0 || f.age < f.life);
    this.puffs.sort((a, b) => Number(b.smoke) - Number(a.smoke)); // flames in front of smoke
    for (const f of this.puffs) {
      if (f.wait > 0) { f.wait -= dt; continue; }
      f.age += dt;
      const k = Math.min(1, f.age / f.life);
      const slow = dt * (1 - k * 0.8);
      f.x += f.vx * slow; f.y += f.vy * slow; f.z += f.vz * slow;
      const size = f.size * (0.55 + 0.75 * Math.sqrt(k));
      // Thin smoke, soon gone: enemies must stay visible through it.
      if (f.smoke) { this.smoke.put(f.x, f.y, f.z, size * 1.2, SMOKE, 0.38 * Math.min(1, k * 5) * (1 - k), f.seed); continue; }
      const c = k < 0.35 ? this.shade.lerpColors(FIRE[0]!, FIRE[1]!, k / 0.35) : this.shade.lerpColors(FIRE[1]!, FIRE[2]!, (k - 0.35) / 0.65);
      // Covers instead of adding up, or many flames together would turn white.
      this.smoke.put(f.x, f.y, f.z, size, c, 0.85 * (1 - k * k), f.seed);
    }
    this.light.end();
    this.smoke.end();
    for (const l of this.lamps) { l.age += dt; l.light.intensity = l.peak * this.lampPower * Math.max(0, 1 - l.age / 0.4) ** 2; }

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
