import { ADAPTIVE, DT, PLAYER, type PlayerState } from '@sgmo/shared';

const unit = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Notices when a boss is too much for whoever plays, and brings healing more often. It never touches the boss:
 * its health, its damage and its phases are the same for everyone.
 */
export class AdaptiveDifficultySystem {
  /** Lost fights against the boss of each level, while the room lasts. */
  private readonly lost = new Map<string, number>();
  private level = '';
  private fighting = false;
  private seconds = 0;
  private taken = 0;
  private lives = 0;
  private unhurt = 0;
  private aids = 0;
  private sinceAid = 0;
  /** Health of the boss at the last aid. */
  private aidAt = 1;

  /** Another match begins. */
  reset(): void { this.fighting = false; }

  /** The boss of this level appears. */
  begin(level: string): void {
    this.level = level;
    this.fighting = true;
    this.seconds = this.taken = this.lives = this.unhurt = this.aids = this.sinceAid = 0;
    this.aidAt = 1;
  }

  tick(): void {
    if (!this.fighting) return;
    this.seconds += DT;
    this.unhurt += DT;
    this.sinceAid += DT;
  }

  playerHurt(damage: number): void { this.taken += damage; this.unhurt = 0; }
  lifeLost(): void { this.lives += 1; }

  /** Everyone is out. */
  failed(): void {
    if (this.fighting) this.lost.set(this.level, this.attempts + 1);
    this.fighting = false;
  }
  beaten(): void { this.lost.delete(this.level); this.fighting = false; }

  get attempts(): number { return this.lost.get(this.level) ?? 0; }

  /** 0 = at ease, 1 = overwhelmed. */
  struggle(players: readonly PlayerState[]): number {
    if (!this.fighting || players.length === 0) return 0;
    const { weights, time, damage, attempts } = ADAPTIVE;
    const health = players.reduce((sum, p) => sum + (p.status === 'alive' ? p.hp / PLAYER.maxHp : 0), 0) / players.length;
    return unit(weights.health * (1 - health)
      + weights.time * unit((this.seconds - time.normal) / time.worst)
      + weights.damage * unit(this.taken / (damage * players.length))
      + weights.attempts * unit((this.attempts + this.lives / 2) / attempts));
  }

  /** 1 after some seconds without being hit. */
  get skill(): number { return unit(this.unhurt / ADAPTIVE.flawless); }

  /** Whether a healing sphere should come now. Only for those who keep hurting the boss: waiting brings nothing. */
  aid(players: readonly PlayerState[], bossHealth: number): boolean {
    const { struggle, health, dealt, seconds, max } = ADAPTIVE.aid;
    if (!this.fighting || this.aids >= max || this.sinceAid < seconds || this.aidAt - bossHealth < dealt) return false;
    if (!players.some((p) => p.status === 'alive' && p.hp <= PLAYER.maxHp * health) || this.struggle(players) < struggle) return false;
    this.aids += 1;
    this.sinceAid = 0;
    this.aidAt = bossHealth;
    return true;
  }
}
