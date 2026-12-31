import { BUFF } from './combat.ts';
import { DT, GRENADE, MAX_PITCH, MOUNT, MOVE, PLAYER, type MoveRules } from './config.ts';
import { groundEffect } from './hazards.ts';
import type { Box, Level } from './level.ts';

/** One tick of player intent. `aim` is a yaw in radians, or null to face the movement direction. */
export interface PlayerInput { seq: number; mx: number; mz: number; jump: boolean; crouch: boolean; fire: boolean; aim: number | null;
  /** Only used in `shoulder` mode. `pitch`: radians, up is positive. */
  pitch?: number; sprint?: boolean; reload?: boolean; grenade?: boolean;
  /** Lying face down. Wins over `crouch`. */
  prone?: boolean;
  /** Climb on the T-Rex beside the player, or get off. Acts once per press. */
  ride?: boolean }

/** Fields the movement step reads and writes. The schema player and the client's prediction both fit. */
export interface Mover { x: number; y: number; z: number; vy: number; facing: number; crouch: boolean; prone: boolean; grounded: boolean;
  /** On a T-Rex: x, y, z are its feet. Only the server changes it. */
  riding: boolean; climbing: boolean;
  /** Seconds left of extra speed. Only the server changes it. */
  haste: number }

type Stance = Pick<Mover, 'crouch' | 'prone' | 'riding'>;
export const bodyHeight = (m: Stance): number => m.riding ? MOUNT.height : m.prone ? PLAYER.proneHeight : m.crouch ? PLAYER.crouchHeight : PLAYER.standHeight;
/** Height of the muzzle above the feet. */
export const muzzleHeight = (m: Stance): number => m.riding ? MOUNT.muzzle : m.prone ? PLAYER.muzzleProne : m.crouch ? PLAYER.muzzleCrouch : PLAYER.muzzleStand;

export interface Bounds { minX: number; maxX: number }

/** Wire format of an input: [seq, mx, mz, bits, aim|null, pitch?]. mx/mz are integers in -100..100. */
export type InputWire = [seq: number, mx: number, mz: number, bits: number, aim: number | null, pitch?: number];

export function encodeInput(i: PlayerInput): InputWire {
  const wire: InputWire = [i.seq, Math.round(i.mx * 100), Math.round(i.mz * 100),
    (i.jump ? 1 : 0) | (i.crouch ? 2 : 0) | (i.fire ? 4 : 0) | (i.reload ? 8 : 0) | (i.sprint ? 16 : 0) | (i.grenade ? 32 : 0) | (i.prone ? 64 : 0) | (i.ride ? 128 : 0), i.aim === null ? null : Math.round(i.aim * 1000) / 1000];
  if (i.pitch !== undefined) wire.push(Math.round(i.pitch * 1000) / 1000);
  return wire;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Validates untrusted data. Both ends decode, so client prediction sees the exact values the server will use. */
export function decodeInput(raw: unknown): PlayerInput | null {
  if (!Array.isArray(raw) || (raw.length !== 5 && raw.length !== 6)) return null;
  const [seq, ax, az, bits, aim, pitch = 0] = raw as unknown[];
  if (!isNum(seq) || !Number.isSafeInteger(seq) || seq <= 0 || !isNum(ax) || !isNum(az) || !isNum(bits)) return null;
  if ((aim !== null && !isNum(aim)) || !isNum(pitch)) return null;
  let mx = ax / 100;
  let mz = az / 100;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  return { seq, mx, mz, jump: (bits & 1) !== 0, crouch: (bits & 2) !== 0, fire: (bits & 4) !== 0, reload: (bits & 8) !== 0, sprint: (bits & 16) !== 0, grenade: (bits & 32) !== 0, prone: (bits & 64) !== 0, ride: (bits & 128) !== 0,
    aim: aim === null ? null : wrapAngle(aim as number), pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch)) };
}

export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

const EPS = 1e-4;

/** True when a body at (x, z) with this radius overlaps the box footprint. */
export function overlapsBox(b: Box, x: number, z: number, r: number): boolean {
  return Math.abs(x - b.x) < b.w / 2 + r - EPS && Math.abs(z - b.z) < b.d / 2 + r - EPS;
}

/** Moves a body on the ground plane, sliding along boxes taller than its feet. Returns true if blocked. */
export function moveHorizontal(m: { x: number; y: number; z: number }, dx: number, dz: number, r: number, level: Level): boolean {
  let blocked = false;
  m.x += dx;
  for (const b of level.boxes) {
    if (m.y >= b.h - 0.01 || !overlapsBox(b, m.x, m.z, r)) continue;
    m.x = dx === 0 ? b.x + Math.sign(m.x - b.x || 1) * (b.w / 2 + r) : b.x - Math.sign(dx) * (b.w / 2 + r);
    blocked = true;
  }
  m.z += dz;
  for (const b of level.boxes) {
    if (m.y >= b.h - 0.01 || !overlapsBox(b, m.x, m.z, r)) continue;
    m.z = dz === 0 ? b.z + Math.sign(m.z - b.z || 1) * (b.d / 2 + r) : b.z - Math.sign(dz) * (b.d / 2 + r);
    blocked = true;
  }
  return blocked;
}

export function groundHeight(x: number, z: number, y: number, r: number, level: Level): number {
  let g = 0;
  for (const b of level.boxes) if (b.h > g && y >= b.h - 0.01 && overlapsBox(b, x, z, r)) g = b.h;
  return g;
}

/** The climbable wall this body touches and pushes against, if its top is still above. */
function wallToClimb(m: Mover, i: PlayerInput, level: Level): Box | undefined {
  const r = PLAYER.radius;
  const reach = 0.02;
  return level.boxes.find((b) => {
    if (!b.climb || m.y >= b.h - 0.01 || !overlapsBox(b, m.x, m.z, r + reach)) return false;
    const besideX = Math.abs(m.x - b.x) >= b.w / 2 + r - reach;
    const push = besideX ? -Math.sign(m.x - b.x) * i.mx : -Math.sign(m.z - b.z) * i.mz;
    return push > 0.3;
  });
}

/** Only forwards, and never while firing. */
export function sprinting(i: PlayerInput): boolean {
  if (!i.sprint || i.fire || i.aim === null) return false;
  const forward = i.mx * Math.cos(i.aim) + i.mz * Math.sin(i.aim);
  return forward > 0.5 && forward > 0.6 * Math.hypot(i.mx, i.mz);
}

/**
 * Deterministic fixed step. The server runs it as the authority; the client runs the same code
 * to predict its own character and to replay unacknowledged inputs.
 */
export function stepMovement(m: Mover, i: PlayerInput, bounds: Bounds, level: Level, rules: MoveRules = MOVE.side): void {
  m.prone = i.prone === true && m.grounded && !m.riding;
  m.crouch = i.crouch && m.grounded && !m.prone && !m.riding;
  const quick = m.haste > 0 && !m.riding;
  const speed = (m.prone ? rules.prone : m.crouch ? rules.crouch : sprinting(i) ? rules.sprint : rules.walk) * (m.riding ? MOUNT.speedFactor : quick ? BUFF.haste : 1);
  const ground = groundEffect(level, m.x, m.y, m.z);
  moveHorizontal(m, (i.mx * speed * ground.slow + ground.vx) * DT, (i.mz * speed * ground.slow + ground.vz) * DT, PLAYER.radius, level);
  m.x = Math.min(bounds.maxX, Math.max(bounds.minX, m.x));
  m.z = Math.min(level.halfWidth - PLAYER.radius, Math.max(-level.halfWidth + PLAYER.radius, m.z));

  const wall = m.crouch || m.prone || m.riding ? undefined : wallToClimb(m, i, level);
  m.climbing = wall !== undefined;
  if (wall) {
    m.y = Math.min(wall.h, m.y + PLAYER.climbSpeed * DT);
    m.vy = 0;
    m.grounded = false;
    turn(m, i);
    return;
  }

  if (i.jump && m.grounded && !m.crouch && !m.prone) { m.vy = m.riding ? MOUNT.jumpVelocity : PLAYER.jumpVelocity * (quick ? BUFF.hasteJump : 1); m.grounded = false; }
  const floor = groundHeight(m.x, m.z, m.y, PLAYER.radius, level);
  m.vy -= PLAYER.gravity * level.gravity * DT;
  m.y += m.vy * DT;
  if (m.y <= floor) { m.y = floor; m.vy = 0; m.grounded = true; } else { m.grounded = false; }

  turn(m, i);
}

function turn(m: Mover, i: PlayerInput): void {
  if (i.aim !== null) m.facing = i.aim;
  else if (Math.hypot(i.mx, i.mz) > 0.1) m.facing = Math.atan2(i.mz, i.mx);
}

export interface Flying { x: number; y: number; z: number; vx: number; vy: number; vz: number }

/** One tick of a grenade: falls, and bounces off the ground and boxes. The server decides where it explodes; the browser draws the same path. */
export function stepGrenade(g: Flying, level: Level): void {
  const { bounce, gravity, radius } = GRENADE;
  const inside = () => level.boxes.some((b) => g.y < b.h && overlapsBox(b, g.x, g.z, radius));
  g.x += g.vx * DT;
  if (inside()) { g.x -= g.vx * DT; g.vx *= -bounce; }
  g.z += g.vz * DT;
  if (inside()) { g.z -= g.vz * DT; g.vz *= -bounce; }
  const above = g.y;
  g.vy -= gravity * DT;
  g.y += g.vy * DT;
  const floor = groundHeight(g.x, g.z, above, radius, level) + radius;
  if (g.y > floor) return;
  g.y = floor;
  g.vy = g.vy < -1.5 ? -g.vy * bounce : 0;
  g.vx *= 0.7;
  g.vz *= 0.7;
}
