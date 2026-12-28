import { BOSS_CANNON, DT, type BossMove } from '@sgmo/shared';
import { aimedHeight, dash, startDash, type Turn } from './brains.ts';

const angry = ({ e }: Turn) => e.hp < e.maxHp / 2;
const pause = (t: Turn) => (angry(t) ? 1.3 : 2);

/** The Iron Colossus fires from the cannon on its shoulder. */
function colossusVolley({ sim, e, def, target }: Turn): void {
  const { forward, left, height } = BOSS_CANNON;
  const [cos, sin] = [Math.cos(e.facing), Math.sin(e.facing)];
  // The cannon is off to one side, so its aim turns inwards to meet the line the boss faces. Never closer than just past the muzzle.
  const dist = Math.max(forward + 2, target.dist);
  const yaw = e.facing + Math.atan2(left, dist - forward);
  const slope = (target.p.y + aimedHeight(target.p) - height) / Math.hypot(left, dist - forward);
  for (const off of [-0.16, 0, 0.16]) sim.enemyShot(e.x + cos * forward + sin * left, height, e.z + sin * forward - cos * left, yaw + off, slope, def.shot, def.damage, true);
}

/** Every attack a boss can have. A world picks which ones, and in which order. `burst` keeps going, shot by shot, until `meta.shots` is 0. */
const MOVES: Record<BossMove, { start(t: Turn): void; burst?(t: Turn): void }> = {
  /** Aimed fans of three. */
  volley: {
    start(t) { t.meta.shots = angry(t) ? 5 : 3; t.meta.cooldown = 0; },
    burst(t) {
      const { sim, e, meta, def, target: { p, dist } } = t;
      if (e.kind === 'boss') colossusVolley(t);
      else {
        const y = def.height * 0.65;
        for (const off of [-0.16, 0, 0.16]) sim.enemyShot(e.x, y, e.z, e.facing + off, (p.y + aimedHeight(p) - y) / Math.max(2, dist), def.shot, def.damage);
      }
      meta.shots -= 1;
      meta.cooldown = meta.shots > 0 ? 0.35 : pause(t);
    },
  },
  /** Chest-high fan: crouch. */
  sweep: { start(t) {
    const { sim, e, def } = t;
    const n = angry(t) ? 13 : 9;
    for (let i = 0; i < n; i++) sim.enemyShot(e.x, 1.4, e.z, e.facing + (i / (n - 1) - 0.5) * 2, 0, def.shot * 0.75, def.damage * 1.25, true);
  } },
  /** Ring along the ground: jump. */
  slam: { start({ sim, e }) { sim.shockwave(e.x, e.z, 9, 22); } },
  /** Low shots in every direction: jump, or stand between two. */
  ring: { start(t) {
    const { sim, e, meta, def } = t;
    const n = angry(t) ? 20 : 14;
    meta.spin += 0.2;
    for (let i = 0; i < n; i++) sim.enemyShot(e.x, 0.45, e.z, meta.spin + (i / n) * Math.PI * 2, 0, def.shot * 0.65, def.damage);
  } },
  /** A rotating stream. */
  spiral: {
    start(t) { t.meta.shots = angry(t) ? 22 : 15; t.meta.cooldown = 0; t.meta.spin = t.e.facing - 1.1; },
    burst(t) {
      const { sim, e, meta, def } = t;
      for (const off of [0, Math.PI]) sim.enemyShot(e.x, 1.1, e.z, meta.spin + off, 0, def.shot * 0.7, def.damage * 0.8);
      meta.spin += 0.24;
      meta.shots -= 1;
      meta.cooldown = meta.shots > 0 ? 0.1 : pause(t);
    },
  },
  /** Bombs the ground where the players stand. */
  rain: { start(t) {
    const { sim, def } = t;
    sim.state.players.forEach((p) => {
      if (p.status !== 'alive') return;
      sim.blast(p.x, p.z, 1.9, 1.15, def.damage * 1.4, 'boss');
      for (let i = angry(t) ? 3 : 2; i > 0; i--) sim.blast(p.x + (sim.rng() - 0.5) * 9, (sim.rng() - 0.5) * sim.level.halfWidth * 2, 1.7, 1.3 + i * 0.15, def.damage * 1.4, 'boss');
    });
  } },
  /** Runs across the arena. */
  charge: { start(t) { startDash(t.meta, angry(t) ? 0.85 : 0.7); } },
  summon: { start(t) {
    const { sim, e, def } = t;
    if (sim.state.enemies.size >= 5) return;
    const [first, second] = def.minions ?? ['grunt', angry(t) ? 'drone' : 'grunt'];
    sim.spawnEnemy(first, e.x, sim.level.halfWidth + 1.5);
    sim.spawnEnemy(second, e.x, -sim.level.halfWidth - 1.5);
  } },
};

export function bossBrain(t: Turn): void {
  const { sim, e, meta, def, target: { dx, dz, dist } } = t;
  if (!dash(t)) {
    const move = MOVES[def.moves[(meta.moveIndex + def.moves.length - 1) % def.moves.length]!];
    if (meta.windup > 0) {
      meta.windup -= DT;
      e.anim = 'windup';
      if (meta.windup > 0) return;
      e.anim = 'attack';
      meta.cooldown = pause(t);
      move.start(t);
      return;
    }
    if (meta.shots > 0) {
      e.anim = 'attack';
      if (meta.cooldown <= 0) move.burst!(t);
      return;
    }
    if (meta.cooldown <= 0) { meta.moveIndex += 1; meta.windup = angry(t) ? 0.65 : 0.95; return; }
    if (dist > 7) sim.walk(e, meta, dx, dz, def.speed * (angry(t) ? 1.4 : 1));
  }
  const zone = sim.level.zones[sim.state.zone];
  if (!zone) return;
  e.x = Math.min(zone.gateX - 3, Math.max(zone.triggerX + 6, e.x));
  e.z = Math.max(-3.5, Math.min(3.5, e.z));
}
