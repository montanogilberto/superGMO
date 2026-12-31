import { REWARDS, type RewardKind } from '@sgmo/shared';

export interface FightNow {
  /** Players still in the match. */
  players: number;
  /** 0..1: how much they are struggling, and how cleanly they are fighting. */
  struggle: number; skill: number;
  critical: boolean;
  /** This boss carries the exclusive weapon. */
  exclusive: boolean;
}

/**
 * Decides what a boss drops. It only listens to health actually taken, never to the number of hits:
 * the health of a boss never grows back, so there is no way to get more out of it by hitting without hurting.
 */
export class BossRewardSystem {
  /** Lowest health so far, as a fraction. */
  private low = 1;
  private readonly rng: () => number;
  constructor(rng: () => number) { this.rng = rng; }

  /** A new boss. */
  begin(): void { this.low = 1; }

  /** The boss is left with this fraction of its health. Returns what falls from it. */
  damaged(health: number, now: FightNow): RewardKind[] {
    const from = this.low;
    if (health >= from) return [];
    this.low = health;
    if (health <= 0) return []; // nothing to fight for any more
    const out: RewardKind[] = [];
    const crossed = (at: number) => from > at && health <= at;
    for (const { at, kind, each } of REWARDS.marks) {
      if (!crossed(at)) continue;
      if (kind === 'exclusive' && !now.exclusive) { out.push(this.draw('special', now.struggle)); continue; }
      const reward = kind === 'exclusive' ? 'weapon' : kind === 'common' || kind === 'special' ? this.draw(kind, now.struggle) : kind;
      for (let i = each ? now.players : 1; i > 0; i--) out.push(reward);
    }
    const { step } = REWARDS;
    for (let i = Math.ceil(from / step - 1e-6) - 1; i > 0 && i * step >= health - 1e-9; i--) {
      if (REWARDS.marks.some((m) => Math.abs(m.at - i * step) < 1e-6)) continue;
      if (this.rng() < BossRewardSystem.chance(now)) out.push(this.draw(now.critical ? 'special' : 'common', now.struggle));
    }
    return out;
  }

  static chance({ critical, struggle, skill }: FightNow): number {
    const base = critical ? REWARDS.criticalChance : REWARDS.chance;
    return Math.min(REWARDS.maxChance, (base + REWARDS.struggleChance * struggle) * (1 + REWARDS.skillFactor * skill));
  }

  /** Whoever struggles finds healing more often. */
  private draw(table: 'common' | 'special', struggle: number): RewardKind {
    const odds = Object.entries(REWARDS[table]).map(([kind, w]) => [kind as RewardKind, kind === 'heal' ? w * (1 + REWARDS.struggleHeal * struggle) : w] as const);
    let roll = this.rng() * odds.reduce((sum, [, w]) => sum + w, 0);
    for (const [kind, w] of odds) if ((roll -= w) < 0) return kind;
    return odds[0]![0];
  }
}
