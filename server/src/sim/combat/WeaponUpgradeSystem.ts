import { EXCLUSIVE, WEAPON_RANK, bestWeapon, campaignLevel, type PickupKind, type WeaponId } from '@sgmo/shared';

/** Which weapons a level offers. They get better along the campaign. */
export class WeaponUpgradeSystem {
  private level = 0;

  /** `id`: of the level about to be played. */
  begin(id: string): void { this.level = campaignLevel(id); }

  /** What lies on the ground where the level says `kind`: from level 6 on, the laser gives way to better weapons. */
  found(kind: PickupKind): PickupKind { return kind === 'laser' ? bestWeapon(this.level) as PickupKind : kind; }

  /** The boss of this level carries the exclusive weapon. */
  get exclusive(): boolean { return this.level >= EXCLUSIVE.from; }

  /** What a boss drops. */
  fromBoss(critical: boolean): PickupKind {
    return (critical && this.exclusive ? EXCLUSIVE.weapon : bestWeapon(this.level)) as PickupKind;
  }

  /** A worse weapon stays on the ground. */
  accepts(held: string, found: WeaponId): boolean { return WEAPON_RANK[found] >= (WEAPON_RANK[held as WeaponId] ?? 0); }
}
