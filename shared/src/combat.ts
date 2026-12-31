import type { BuffKind, PickupKind, WeaponId } from './config.ts';
import { WORLDS } from './worlds/index.ts';

/** Tuning of the boss fights: phases, what bosses drop, temporary advantages and help for whoever struggles. */

// ---------------------------------------------------------------- phases

export type BossPhase = 1 | 2 | 3 | 4;
export interface PhaseRules {
  /** The phase lasts while the boss has more than this fraction of its health. */
  above: number;
  /** Seconds between attacks and of warning before each one; `speed` multiplies its own. */
  pause: number; windup: number; speed: number;
  /** Longer bursts, denser fans, more bombs. */
  fierce: boolean;
  /** Shows a weak point. */
  exposed: boolean;
}
/** Defensive, aggressive, vulnerable, critical. */
export const BOSS_PHASES: Record<BossPhase, PhaseRules> = {
  1: { above: 0.7, pause: 2, windup: 0.95, speed: 1, fierce: false, exposed: false },
  2: { above: 0.45, pause: 1.3, windup: 0.65, speed: 1.4, fierce: true, exposed: false },
  3: { above: 0.2, pause: 1.6, windup: 0.8, speed: 1.1, fierce: false, exposed: true },
  4: { above: 0, pause: 1.05, windup: 0.58, speed: 1.5, fierce: true, exposed: false },
};
export function phaseOf(health: number): BossPhase {
  return health > BOSS_PHASES[1].above ? 1 : health > BOSS_PHASES[2].above ? 2 : health > BOSS_PHASES[3].above ? 3 : 4;
}

export const WEAK_POINT = {
  damage: 1.5,
  /** Seconds in one place. */
  every: 4,
  /** `shoulder` mode: size of the sphere to hit. In `side` nobody aims up or down, so what counts is the side the shot comes from (radians). */
  radius: 0.8, angle: 0.42,
  /** How far it appears from the line between the boss and its target. */
  offMin: 0.25, offMax: 0.65,
} as const;
/** Centre of the weak point of a boss, on its surface. */
export function weakPointAt(e: { x: number; y: number; z: number; weakAt: number }, { radius, height }: { radius: number; height: number }): { x: number; y: number; z: number } {
  return { x: e.x + Math.cos(e.weakAt) * radius, y: e.y + height * 0.5, z: e.z + Math.sin(e.weakAt) * radius };
}

// ---------------------------------------------------------------- rewards

/** `weapon` becomes whatever the level offers (see `WEAPON_TIERS`). */
export type RewardKind = 'heal' | 'weapon' | BuffKind;
type Odds = Partial<Record<RewardKind, number>>;

export const REWARDS = {
  /**
   * Certain rewards, by the health the boss has left. They come from damage done, not from the number of hits, and each one comes once.
   * `common` and `special` are drawn from the tables below; `exclusive` is the weapon of the last bosses, and `special` for the others. `each`: one for every player.
   */
  marks: [
    { at: 0.85, kind: 'heal', each: true },
    { at: 0.7, kind: 'weapon', each: true },
    { at: 0.55, kind: 'guard', each: true },
    { at: 0.4, kind: 'common', each: false },
    { at: 0.3, kind: 'crit', each: false },
    { at: 0.2, kind: 'exclusive', each: true },
    { at: 0.1, kind: 'special', each: false },
  ] as readonly { at: number; kind: RewardKind | 'common' | 'special' | 'exclusive'; each: boolean }[],
  /** Besides, every `step` of its health taken may bring something, with this chance. */
  step: 0.05, chance: 0.06, criticalChance: 0.22, maxChance: 0.6,
  /** Added to the chance for whoever struggles, who also finds healing this much more often; and multiplied for whoever fights without being hit. */
  struggleChance: 0.35, struggleHeal: 6, skillFactor: 0.5,
  common: { heal: 16, energy: 20, haste: 20, power: 16, guard: 14 } as Odds,
  special: { crit: 34, power: 26, heal: 10, haste: 12, energy: 12 } as Odds,
  /** Seconds on the ground. They blink during the last `ending`. */
  ttl: 16, ending: 3,
  /** Rewards on the ground at once. */
  limit: 7,
  /** Distance from the body of the boss: they have to be fetched. */
  distance: 2.4,
} as const;

/** Fraction of full health. The medkits of the levels give `medkit` points. */
export const HEALING = { heal: 0.25, medkit: 40 } as const;

export const BUFFS: Record<BuffKind, { seconds: number }> = {
  power: { seconds: 8 }, energy: { seconds: 7 }, guard: { seconds: 10 }, haste: { seconds: 9 }, crit: { seconds: 6 },
};
export const BUFF = {
  power: 1.25, crit: 1.6,
  /** Both together never multiply damage by more than this. */
  maxDamage: 1.8,
  /** Damage the shield takes before it breaks. */
  guard: 45,
  /** Ground speed and jump. On foot only. */
  haste: 1.3, hasteJump: 1.1,
  /** Seconds between shots are multiplied by this; it also refills the magazine and the grenades. */
  energy: 0.8,
} as const;

/** Seconds between shots of this player. Server and browser must agree, or shots would be drawn that never happened. */
export const shotCooldown = (p: { energy: number }, cooldown: number): number => cooldown * (p.energy > 0 ? BUFF.energy : 1);

// ---------------------------------------------------------------- weapons

/** Position in the whole campaign, from 1 to 50; 0 outside it (training). */
export function campaignLevel(id: string): number {
  return WORLDS.flatMap((w) => w.levels).findIndex((l) => l.id === id) + 1;
}
/** The best weapon found in the levels from `from` on. */
export const WEAPON_TIERS: readonly { from: number; weapon: WeaponId }[] = [
  { from: 16, weapon: 'storm' }, { from: 11, weapon: 'rail' }, { from: 6, weapon: 'plasma' }, { from: 0, weapon: 'laser' },
];
export const bestWeapon = (level: number): WeaponId => WEAPON_TIERS.find((t) => level >= t.from)!.weapon;
/** Only the bosses from this level on carry it, and only drop it in their critical phase. */
export const EXCLUSIVE = { from: 20, weapon: 'omega' as WeaponId } as const;
/** A weapon never replaces a better one. */
export const WEAPON_RANK: Record<WeaponId, number> = { rifle: 0, heavy: 0, spread: 1, laser: 1, plasma: 2, rail: 3, storm: 4, omega: 5, cannon: 6 };

const NOT_WEAPONS: readonly PickupKind[] = ['health', 'life', 'meat', 'heal', 'power', 'energy', 'guard', 'haste', 'crit'];
export const isWeapon = (kind: PickupKind): kind is Extract<PickupKind, WeaponId> => !NOT_WEAPONS.includes(kind);
export const isBuff = (kind: string): kind is BuffKind => kind in BUFFS;

// ---------------------------------------------------------------- help for whoever struggles

export const ADAPTIVE = {
  /** How much each sign counts. They add up to 1. */
  weights: { health: 0.3, time: 0.2, damage: 0.25, attempts: 0.25 },
  /** Seconds of fight that are normal, and how many more count as the worst. */
  time: { normal: 45, worst: 75 },
  /** Damage taken per player that counts as the worst, and lost attempts. A life lost is half an attempt. */
  damage: 250, attempts: 3,
  /** A healing sphere comes when they struggle this much, someone is this low, they have kept fighting (`dealt` of the boss' health) and some seconds have passed. */
  aid: { struggle: 0.4, health: 0.5, dealt: 0.03, seconds: 10, max: 6 },
  /** Seconds without being hit that count as fighting perfectly. */
  flawless: 10,
} as const;
