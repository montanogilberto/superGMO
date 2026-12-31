import { BUFF, BUFFS, DT, type BuffKind, type PlayerState } from '@sgmo/shared';

const KINDS = Object.keys(BUFFS) as BuffKind[];

/** Temporary advantages of each player. The state shows whole seconds; the exact time is kept here. */
export class CombatBuffSystem {
  private readonly left = new Map<string, Partial<Record<BuffKind, number>>>();

  /** Taking the same one again starts its time over; it never adds up. */
  grant(p: PlayerState, key: string, kind: BuffKind): void {
    const { seconds } = BUFFS[kind];
    this.left.set(key, { ...this.left.get(key), [kind]: seconds });
    p[kind] = seconds;
    if (kind === 'guard') p.shield = BUFF.guard;
  }

  tick(p: PlayerState, key: string): void {
    const own = this.left.get(key);
    if (!own) return;
    for (const kind of KINDS) {
      const now = own[kind];
      if (!now) continue;
      const left = Math.max(0, now - DT);
      own[kind] = left < 1e-6 ? 0 : left;
      p[kind] = Math.ceil(own[kind]);
      if (kind === 'guard' && p.guard === 0) p.shield = 0;
    }
  }

  /** When a player falls, and between matches. */
  clear(p: PlayerState, key: string): void {
    this.left.delete(key);
    for (const kind of KINDS) p[kind] = 0;
    p.shield = 0;
  }

  forget(key: string): void { this.left.delete(key); }

  /** What this player's damage is multiplied by. */
  static damage(p: Pick<PlayerState, 'power' | 'crit'>): number {
    return Math.min(BUFF.maxDamage, (p.power > 0 ? BUFF.power : 1) * (p.crit > 0 ? BUFF.crit : 1));
  }

  /** The shield takes what it can. Returns the damage that gets through. */
  absorb(p: PlayerState, key: string, damage: number): number {
    const taken = Math.min(p.shield, damage);
    if (taken === 0) return damage;
    p.shield -= taken;
    if (p.shield === 0) { p.guard = 0; const own = this.left.get(key); if (own) own.guard = 0; }
    return damage - taken;
  }
}
