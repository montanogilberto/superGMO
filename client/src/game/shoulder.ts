import { Vector3, type PerspectiveCamera } from 'three';
import { MUZZLE_FORWARD, enemyDef, type Box, type EnemyKind, type Level } from '@sgmo/shared';
import type { Look } from './Input';

const VIEW = {
  fov: 60,
  /** Upright phones see too little to the sides with the normal lens. */
  portraitFov: 75,
  /** Added while sprinting. */
  sprintFov: 6,
  distance: 2.9, right: 0.6, up: 1.6,
  /** Goes down less than the character does (about 0.5), or he would look as tall as when standing. */
  upCrouch: 1.38,
  upProne: 0.85,
  /** On the T-Rex: high enough to see over its head, and far enough to see it. */
  upRide: 3.1, distanceRide: 5,
  /** Free space kept between the camera and anything solid. */
  skin: 0.22,
  /** How far the camera may go past the edge of the path. */
  overEdge: 0.6,
  /** Closer than this, the player's own character would cover the screen. */
  hideCloserThan: 1.1,
  /** The crosshair aims at this distance when nothing is behind it. */
  far: 60,
} as const;

/** What the crosshair can point at. `lead*`: how far ahead of its drawing the enemy already is on the server. */
export interface Target { kind: EnemyKind; x: number; y: number; z: number; leadX: number; leadY: number; leadZ: number }

/** Part of the line inside a box grown by `skin`: [enter, exit] along it, or null. */
function crossBox(o: Vector3, d: Vector3, b: Box, skin: number): [number, number] | null {
  let lo = -Infinity;
  let hi = Infinity;
  for (const [p, v, min, max] of [
    [o.x, d.x, b.x - b.w / 2 - skin, b.x + b.w / 2 + skin], [o.y, d.y, -1, b.h + skin], [o.z, d.z, b.z - b.d / 2 - skin, b.z + b.d / 2 + skin],
  ] as const) {
    if (Math.abs(v) < 1e-9) { if (p < min || p > max) return null; continue; }
    const a = (min - p) / v;
    const c = (max - p) / v;
    lo = Math.max(lo, Math.min(a, c));
    hi = Math.min(hi, Math.max(a, c));
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The same for an upright cylinder. */
function crossBody(o: Vector3, d: Vector3, t: Target, radius: number, height: number): [number, number] | null {
  const x = o.x - t.x;
  const z = o.z - t.z;
  const a = d.x * d.x + d.z * d.z;
  if (a < 1e-9) return null;
  const b = x * d.x + z * d.z;
  const disc = b * b - a * (x * x + z * z - radius * radius);
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  let lo = (-b - root) / a;
  let hi = (-b + root) / a;
  if (Math.abs(d.y) < 1e-9) return o.y >= t.y && o.y <= t.y + height ? [lo, hi] : null;
  const y0 = (t.y - o.y) / d.y;
  const y1 = (t.y + height - o.y) / d.y;
  lo = Math.max(lo, Math.min(y0, y1));
  hi = Math.min(hi, Math.max(y0, y1));
  return lo <= hi ? [lo, hi] : null;
}

const direction = ({ yaw, pitch }: Look) => new Vector3(Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));

/** Camera behind the player's right shoulder. Also works out where a shot must go to land on the crosshair. */
export class ShoulderRig {
  private readonly cam: PerspectiveCamera;
  private readonly level: Level;
  private readonly eye = new Vector3();
  private height: number = VIEW.up;
  private distance: number = VIEW.distance;
  private zoom = 0;
  /** Distance it would like, with nothing in the way. */
  private ideal: number = VIEW.distance;

  constructor(cam: PerspectiveCamera, level: Level) { this.cam = cam; this.level = level; }

  /** The camera is squeezed against the character. */
  get blocked(): boolean { return this.distance < VIEW.hideCloserThan; }

  /** How far one can go from `from` along `d`, up to `max`, without leaving the open air. */
  private reach(from: Vector3, d: Vector3, max: number): number {
    let free = max;
    for (const b of this.level.boxes) {
      const hit = crossBox(from, d, b, VIEW.skin);
      if (hit && hit[1] > 0) free = Math.min(free, Math.max(0, hit[0]));
    }
    if (d.y < 0) free = Math.min(free, Math.max(0, (VIEW.skin - from.y) / d.y));
    const edge = this.level.halfWidth + VIEW.overEdge;
    if (d.z !== 0) free = Math.min(free, Math.max(0, (Math.sign(d.z) * edge - from.z) / d.z));
    return free;
  }

  update(at: { x: number; y: number; z: number }, look: Look, o: { crouch: boolean; prone: boolean; riding: boolean; sprint: boolean }, dt: number, shake: number): void {
    const ease = (speed: number) => 1 - Math.exp(-speed * dt);
    this.height += ((o.riding ? VIEW.upRide : o.prone ? VIEW.upProne : o.crouch ? VIEW.upCrouch : VIEW.up) - this.height) * ease(12);
    const pivot = new Vector3(at.x, at.y + this.height, at.z);
    const right = new Vector3(-Math.sin(look.yaw), 0, Math.cos(look.yaw));
    pivot.addScaledVector(right, this.reach(pivot, right, VIEW.right));
    const back = direction(look).negate();
    this.ideal += ((o.riding ? VIEW.distanceRide : VIEW.distance) - this.ideal) * ease(6);
    const free = this.reach(pivot, back, this.ideal);
    // Never through a wall, not even for a moment; backing away again is gradual.
    this.distance = free < this.distance ? free : this.distance + (free - this.distance) * ease(6);
    this.eye.copy(pivot).addScaledVector(back, this.distance);

    const fov = this.cam.aspect < 1 ? VIEW.portraitFov : VIEW.fov;
    this.zoom += ((o.sprint ? VIEW.sprintFov : 0) - this.zoom) * ease(8);
    if (Math.abs(this.cam.fov - fov - this.zoom) > 0.01) { this.cam.fov = fov + this.zoom; this.cam.updateProjectionMatrix(); }
    const j = shake * shake * 0.12;
    this.cam.position.set(this.eye.x + (Math.random() - 0.5) * j, this.eye.y + (Math.random() - 0.5) * j, this.eye.z);
    this.cam.lookAt(this.cam.position.clone().sub(back));
  }

  /** Yaw and pitch from the muzzle, `muzzleUp` above the feet, to whatever is under the crosshair. */
  aim(at: { x: number; y: number; z: number }, muzzleUp: number, look: Look, targets: Iterable<Target>): Look {
    const d = direction(look);
    const from = this.distance; // what is between the camera and the player doesn't count
    let best = from + VIEW.far;
    let point: Vector3 | null = null;
    if (d.y < 0) best = Math.min(best, Math.max(from, -this.eye.y / d.y));
    for (const b of this.level.boxes) {
      const hit = crossBox(this.eye, d, b, 0);
      if (hit && hit[1] > from) best = Math.min(best, Math.max(from, hit[0]));
    }
    for (const t of targets) {
      const { radius, height } = enemyDef(t.kind);
      const hit = crossBody(this.eye, d, t, radius, height);
      if (!hit || hit[1] < from || hit[0] > best) continue;
      best = Math.max(from, hit[0]);
      point = this.eye.clone().addScaledVector(d, best);
      // Beside the player the line of sight and the line of fire differ too much: go for the body itself.
      if (best < from + 2) { point.x = t.x; point.z = t.z; }
      point.x += t.leadX; point.y += t.leadY; point.z += t.leadZ;
    }
    point ??= this.eye.clone().addScaledVector(d, Math.max(best, from + 2));
    const flat = Math.hypot(point.x - at.x, point.z - at.z);
    const muzzle = at.y + muzzleUp;
    return { yaw: Math.atan2(point.z - at.z, point.x - at.x), pitch: Math.atan2(point.y - muzzle, Math.max(0.3, flat - MUZZLE_FORWARD)) };
  }
}
