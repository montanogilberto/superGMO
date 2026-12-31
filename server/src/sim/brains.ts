import { DT, MOUNT, PLAYER, moveHorizontal, type Brain, type EnemyDef, type EnemyState, type PlayerState } from '@sgmo/shared';
import { bossBrain } from './boss.ts';
import type { GameSim } from './GameSim.ts';

/** Server-only enemy data. */
export interface EnemyMeta {
  cooldown: number; windup: number; /** Player keys that damaged it, for the teamwork bonus. */ damagedBy: Set<string>;
  strafe: number; low: boolean;
  /** Seconds left of a dash, and who it already ran over. */
  dash: number; ran: Set<string>;
  /** Boss: position in its attack order, shots left in a burst and their angle. */
  moveIndex: number; shots: number; spin: number;
  /** Boss: seconds until its weak point moves. */
  weakIn: number;
}
export interface Target { p: PlayerState; key: string; dist: number; dx: number; dz: number }
export interface Turn { sim: GameSim; e: EnemyState; key: string; meta: EnemyMeta; def: EnemyDef; target: Target }

/** Where those who shoot from above aim on a player's body: lying down is no shelter from them. */
export const aimedHeight = (p: PlayerState): number => (p.riding ? MOUNT.riderAim : p.prone ? PLAYER.proneHeight / 2 : 0.8);

const DASH_SPEED = 13;

/** Straight run that hurts whoever is in the way, once. Returns true while it lasts. */
export function dash({ sim, e, meta, def }: Turn): boolean {
  if (meta.dash <= 0) return false;
  meta.dash -= DT;
  e.anim = 'attack';
  const limit = sim.level.halfWidth - def.radius;
  moveHorizontal(e, Math.cos(e.facing) * DASH_SPEED * DT, Math.sin(e.facing) * DASH_SPEED * DT, def.radius, sim.level);
  e.z = Math.max(-limit, Math.min(limit, e.z));
  sim.state.players.forEach((p, key) => {
    if (meta.ran.has(key) || p.y - e.y > def.height * 0.6 || Math.hypot(p.x - e.x, p.z - e.z) > def.radius + 0.7) return;
    meta.ran.add(key);
    sim.hurtPlayer(key, def.damage);
  });
  return true;
}
export function startDash(meta: EnemyMeta, seconds: number): void { meta.dash = seconds; meta.ran.clear(); }

/** Warning first, then the attack; in between, it moves and decides when to attack. */
const cycle = (attack: (t: Turn) => void, move: (t: Turn) => void) => (t: Turn): void => {
  const { e, meta } = t;
  if (dash(t)) return;
  if (meta.windup > 0) {
    meta.windup -= DT;
    e.anim = 'windup';
    if (meta.windup > 0) return;
    e.anim = 'attack';
    meta.cooldown = t.def.cooldown;
    attack(t);
    return;
  }
  move(t);
};

/** Stays between `near` and `far`, inside the path, and attacks from there. */
function keepDistance({ sim, e, meta, def, target }: Turn): void {
  const { dx, dz, dist } = target;
  const { halfWidth } = sim.level;
  const flies = def.brain === 'flyer';
  const covered = !flies && sim.covered(e, target.p);
  const inside = Math.abs(e.z) < halfWidth - 0.6;
  if (meta.cooldown <= 0 && inside && !covered && dist < def.far + 3) { meta.windup = def.windup; return; }
  if (!inside) sim.walk(e, meta, dx * 0.2, -e.z, def.speed);
  else if (dist > def.far) sim.walk(e, meta, dx, dz, def.speed);
  else if (dist < def.near) sim.walk(e, meta, -dx, Math.abs(e.z) > halfWidth - 1.2 ? 0 : -dz, def.speed);
  else if (covered) sim.walk(e, meta, meta.strafe, -Math.sign(e.z) * 0.4, def.speed); // comes out from behind the wall
  else if (flies) sim.walk(e, meta, 0, meta.strafe, def.speed * 0.6);
  if (flies && Math.abs(e.z) > halfWidth - 1.2) meta.strafe = -Math.sign(e.z);
}

/** Walks up to `reach` and attacks. */
const closeIn = (reach: number) => ({ sim, e, meta, def, target: { dx, dz, dist } }: Turn): void => {
  if (dist < reach && meta.cooldown <= 0) meta.windup = def.windup;
  else if (dist > Math.min(reach, 1.6)) sim.walk(e, meta, dx, dz, def.speed);
};

const muzzle = (e: EnemyState, y: number) => [e.x + Math.cos(e.facing) * 0.7, y, e.z + Math.sin(e.facing) * 0.7] as const;

export const BRAINS: Record<Brain, (t: Turn) => void> = {
  objective: () => undefined,
  boss: bossBrain,
  melee: cycle(({ sim, e, def, target: { key, p, dist } }) => { if (dist < 2 && p.y - e.y < 1.2) sim.hurtPlayer(key, def.damage); }, closeIn(1.6)),
  shooter: cycle(({ sim, e, meta, def }) => {
    const y = meta.low ? 0.45 : 1.35;
    meta.low = !meta.low;
    sim.enemyShot(...muzzle(e, y), e.facing, 0, def.shot, def.damage, true);
    meta.cooldown += sim.rng() * 0.8;
  }, keepDistance),
  flyer: cycle(({ sim, e, meta, def, target: { p, dist } }) => {
    sim.enemyShot(e.x, e.y, e.z, e.facing, (p.y + aimedHeight(p) - e.y) / Math.max(1, dist), def.shot, def.damage);
    meta.cooldown += sim.rng() * 0.8;
  }, keepDistance),
  lobber: cycle(({ sim, meta, def, target: { p } }) => { sim.blast(p.x, p.z, 1.9, 1.1, def.damage, 'lob'); meta.cooldown += sim.rng(); }, keepDistance),
  charger: cycle(({ meta }) => startDash(meta, 0.6), closeIn(7.5)),
  exploder: cycle(({ sim, e, key, def }) => sim.detonate(key, e, 2.5, def.damage), closeIn(1.7)),
  turret: cycle(({ sim, e, meta, def }) => {
    const y = meta.low ? 0.45 : 1.35;
    meta.low = !meta.low;
    for (const off of [-0.18, 0, 0.18]) sim.enemyShot(...muzzle(e, y), e.facing + off, 0, def.shot, def.damage, true);
  }, ({ meta, def, target }) => { if (meta.cooldown <= 0 && target.dist < 18) meta.windup = def.windup; }),
};
