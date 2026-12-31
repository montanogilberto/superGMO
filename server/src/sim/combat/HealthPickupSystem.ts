import { HEALING, PLAYER, type PickupKind, type PlayerState } from '@sgmo/shared';

/** Medkits of the levels and healing spheres of the bosses. */
export class HealthPickupSystem {
  static handles(kind: PickupKind): kind is 'health' | 'heal' { return kind === 'health' || kind === 'heal'; }

  /** Returns false, and leaves it on the ground, if the player needs none. */
  take(p: PlayerState, kind: 'health' | 'heal'): boolean {
    if (p.hp >= PLAYER.maxHp) return false;
    p.hp = Math.min(PLAYER.maxHp, p.hp + (kind === 'heal' ? Math.round(PLAYER.maxHp * HEALING.heal) : HEALING.medkit));
    return true;
  }
}
