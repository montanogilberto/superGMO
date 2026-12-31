/** Gameplay tuning shared by server (authority) and client (prediction, HUD, camera). */

export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
export const MAX_PLAYERS = 2;
export const CODE_LENGTH = 6;
/** No 0/O, 1/I/L: codes are read aloud and typed on phones. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const PLAYER = {
  radius: 0.45,
  standHeight: 1.7,
  crouchHeight: 0.95,
  /** Below the low shots of the gunners (0.45), so gunfire passes over whoever crawls. */
  proneHeight: 0.4,
  muzzleStand: 1.15,
  muzzleCrouch: 0.6,
  muzzleProne: 0.3,
  speed: 7,
  crouchSpeed: 3,
  proneSpeed: 1.6,
  gravity: 28,
  jumpVelocity: 11,
  climbSpeed: 2.6,
  maxHp: 100,
  lives: 5,
} as const;

/** Respawn / rescue rules. */
export const RESPAWN = {
  /** Seconds a downed player can be rescued before losing a life. */
  downedSeconds: 12,
  /** Seconds a teammate must stay close to complete a rescue. */
  reviveSeconds: 2.5,
  reviveRadius: 2.2,
  /** Fraction of max health after a rescue. */
  reviveHp: 0.5,
  /** Seconds between losing a life and coming back. */
  respawnSeconds: 3,
  invulnerableSeconds: 2.5,
} as const;

export const SCORE = {
  /** Multiplier when both players damaged the enemy. */
  teamworkMultiplier: 1.5,
  revive: 500,
  /** Zone cleared with both players on their feet. */
  fullSquad: 1000,
} as const;

/** Dynamic framing. The server also enforces `leash`, so both players always fit. */
export const CAMERA = {
  fov: 45,
  minDistance: 13,
  /** Near the flagpole, so its top fits. */
  flagDistance: 20,
  maxDistance: 27,
  /** World units kept free on each side of the outermost player. */
  margin: 5,
  /** Camera focus never leaves [edgePadding, levelLength - edgePadding]. */
  edgePadding: 8,
  smoothing: 4,
  /** Maximum distance along X between two active players. */
  leash: 24,
} as const;

export const NET = {
  /** Remote entities are drawn this far in the past, to interpolate between snapshots. */
  interpolationMs: 100,
  /** Unprocessed inputs kept per player; also the burst allowed after a network hiccup. */
  maxQueuedInputs: 12,
  /** Ticks without input before the server simulates an idle player. */
  idleAfterTicks: 6,
} as const;

/** `plasma`, `rail` and `storm` are found further into the campaign; `omega`, only on the last bosses (see combat.ts). */
export type WeaponId = 'rifle' | 'heavy' | 'spread' | 'laser' | 'plasma' | 'rail' | 'storm' | 'omega' | 'cannon';
/** Weapons a player can start with. They never run out; those found in the level replace them for a while. */
export const LOADOUTS = ['rifle', 'heavy'] as const satisfies readonly WeaponId[];
export type LoadoutId = (typeof LOADOUTS)[number];
/** Checks a choice coming from the network. */
export function loadoutOf(raw: unknown): LoadoutId { return LOADOUTS.find((w) => w === raw) ?? 'rifle'; }

/** Explosion where a shot hits: damage at its centre and at its edge, to everyone but whoever took the shot itself. */
export interface Splash { blast: number; damage: number; edgeDamage: number }
/** Of the T-Rex's cannon shells. */
export const SHELL: Splash = { blast: 2.4, damage: 40, edgeDamage: 15 };

export const WEAPONS: Record<WeaponId, {
  damage: number; cooldown: number; speed: number; ttl: number; pellets: number; arc: number; pierce: boolean; ammo: number; splash?: Splash;
}> = {
  rifle: { damage: 10, cooldown: 0.14, speed: 28, ttl: 0.9, pellets: 1, arc: 0, pierce: false, ammo: -1 },
  // Same damage per second as the rifle, in fewer and harder shots.
  heavy: { damage: 20, cooldown: 0.28, speed: 32, ttl: 0.9, pellets: 1, arc: 0, pierce: false, ammo: -1 },
  spread: { damage: 9, cooldown: 0.38, speed: 25, ttl: 0.7, pellets: 5, arc: 0.5, pierce: false, ammo: 40 },
  laser: { damage: 24, cooldown: 0.24, speed: 42, ttl: 0.6, pellets: 1, arc: 0, pierce: true, ammo: 60 },
  // Upgrades: each one does more damage per second than the last, for some seconds of fire.
  plasma: { damage: 24, cooldown: 0.18, speed: 32, ttl: 0.8, pellets: 1, arc: 0, pierce: false, ammo: 34, splash: { blast: 1.8, damage: 14, edgeDamage: 6 } },
  rail: { damage: 56, cooldown: 0.38, speed: 50, ttl: 0.55, pellets: 1, arc: 0, pierce: true, ammo: 15 },
  storm: { damage: 18, cooldown: 0.33, speed: 38, ttl: 0.65, pellets: 3, arc: 0.12, pierce: true, ammo: 18 },
  omega: { damage: 58, cooldown: 0.31, speed: 36, ttl: 0.8, pellets: 1, arc: 0, pierce: false, ammo: 15, splash: { blast: 3, damage: 50, edgeDamage: 20 } },
  // Carried by the T-Rex, for whoever rides it. Its shells also explode.
  cannon: { damage: 60, cooldown: 0.45, speed: 34, ttl: 0.9, pellets: 1, arc: 0, pierce: false, ammo: -1, splash: SHELL },
};

/** `side`: the classic camera that frames both players. `shoulder`: a camera behind each player, with free aim, sprint and reload. */
export type GameMode = 'side' | 'shoulder';

/** Ground speeds per mode. In `side` nobody sprints. */
export interface MoveRules { walk: number; crouch: number; prone: number; sprint: number }
export const MOVE: Record<GameMode, MoveRules> = {
  side: { walk: PLAYER.speed, crouch: PLAYER.crouchSpeed, prone: PLAYER.proneSpeed, sprint: PLAYER.speed },
  shoulder: { walk: 4.8, crouch: 2.4, prone: 1.3, sprint: 7.8 },
};

/** Distance from the player's axis to the muzzle, and the steepest shot allowed (radians). */
export const MUZZLE_FORWARD = 0.7;
export const MAX_PITCH = 1.3;

/** `shoulder` mode: hits on the head count more. Machines have no head to aim for. */
export const HEADSHOT = 2.5;

/** The T-Rex players can ride, once it has been fed. It moves with its rider's own physics, only faster and jumping higher. */
export const MOUNT = {
  /** Multiplies the rider's ground speed. */
  speedFactor: 1.4,
  jumpVelocity: 13.5,
  /** Climbing on with the button: how close. */
  reach: 2.6,
  /** Climbing on by landing on its back: how close to its centre, and between which heights over its feet. */
  landRadius: 1.1, landFrom: 0.4, landTo: 2.2,
  /** From the feet of the T-Rex: its cannons, the rider's hand, and how high enemies can hit. */
  muzzle: 1.5, hand: 2.05, height: 2.6,
  /** What hits below the saddle hurts the T-Rex; above it, the rider. Enemies that aim from above aim at `riderAim`. */
  saddle: 1.65, riderAim: 2.1,
  hp: 250,
  /** How close a player gets its meat: enough to take it from beside the crate it is on. */
  meatReach: 1.8,
  /** Seconds a dead T-Rex stays on the ground, and that its rider can't be hurt after falling off. */
  corpse: 5, fallInvulnerable: 1.5,
  /** Seconds before the same player can climb on again, so getting off is not undone at once. */
  cooldown: 0.8,
  /** Getting off: how far to the side, and the small hop. */
  exitSide: 1.3, exitHop: 5,
} as const;

export const GRENADE = {
  /** Carried at the start of each life; a cleared zone refills them. */
  max: 3,
  /** Seconds from the throw to the explosion, and between throws. */
  fuse: 1.6, cooldown: 0.8,
  /** `lift` is added upwards, so a level throw still flies in an arc. */
  speed: 16, lift: 4.5, height: 1.4,
  gravity: 20, radius: 0.12,
  /** Speed kept after touching something. */
  bounce: 0.42,
  /** Damage at the centre and at the edge of the blast. */
  blast: 4.5, damage: 95, edgeDamage: 30,
} as const;

/** `shoulder` mode: shots must land where the crosshair is, so they fly much faster. `mag` rounds per magazine, `reload` in seconds. */
const SHOULDER_WEAPONS: Record<WeaponId, { speed: number; ttl: number; arc: number; mag: number; reload: number }> = {
  rifle: { speed: 140, ttl: 0.4, arc: 0, mag: 30, reload: 1.6 },
  heavy: { speed: 140, ttl: 0.4, arc: 0, mag: 16, reload: 2 },
  spread: { speed: 110, ttl: 0.22, arc: 0.16, mag: 8, reload: 2.1 },
  laser: { speed: 160, ttl: 0.4, arc: 0, mag: 15, reload: 1.8 },
  plasma: { speed: 130, ttl: 0.4, arc: 0, mag: 25, reload: 1.6 },
  rail: { speed: 190, ttl: 0.4, arc: 0, mag: 6, reload: 1.9 },
  storm: { speed: 150, ttl: 0.35, arc: 0.05, mag: 14, reload: 1.8 },
  omega: { speed: 120, ttl: 0.45, arc: 0, mag: 6, reload: 1.9 },
  cannon: { speed: 120, ttl: 0.45, arc: 0, mag: 0, reload: 0 },
};
export function weaponFor(mode: GameMode, id: WeaponId) {
  return mode === 'shoulder' ? { ...WEAPONS[id], ...SHOULDER_WEAPONS[id] } : { ...WEAPONS[id], mag: 0, reload: 0 };
}

/** What a player fires with: on a T-Rex, its cannons. */
export const heldWeapon = (p: { riding: boolean; weapon: string }): WeaponId => p.riding ? 'cannon' : p.weapon as WeaponId;

/** The flagpole at the end of every level. Reached once every zone is cleared; grabbing it ends the match. */
export const FLAG = {
  pole: 7,
  /** How close along the path. Anywhere across it counts, so nobody can miss the pole: they swing to it at `swing`. */
  reach: 0.7, swing: 14,
  /** Nobody walks past the pole further than this. */
  beyond: 0.5,
  /** Highest point for the feet of whoever holds it, and how fast they slide down. */
  top: 5.2, slide: 4,
  /** Seconds of celebration once everyone is down, and the longest wait for a teammate after the first grab. */
  celebrate: 2.5, wait: 20,
  /** Prize by the height of the feet at the grab, best first. */
  prizes: [{ from: 4.4, points: 5000 }, { from: 3, points: 3000 }, { from: 1.5, points: 2000 }, { from: 0.5, points: 1000 }, { from: 0, points: 500 }],
} as const;
export type Medal = 'gold' | 'silver' | 'bronze';
export const flagPrize = (height: number): number => (FLAG.prizes.find((p) => height >= p.from) ?? FLAG.prizes.at(-1)!).points;
export const medalOf = (points: number): Medal => points >= 5000 ? 'gold' : points >= 2000 ? 'silver' : 'bronze';

/** Key of ENEMIES (see worlds/). */
export type EnemyKind = string;
/** Muzzle of the cannon on the Iron Colossus' left shoulder while it attacks (client/src/game/monster.ts): in front of its centre, to its left, and above the ground. */
export const BOSS_CANNON = { forward: 1.55, left: 0.7, height: 3.8 };
/** Enemy health multiplier when only one player is in the fight. */
export const SOLO_HP_FACTOR = 0.6;

/** Temporary advantages: more damage, faster fire and full magazines, a shield, more speed, and much more damage for less time. */
export type BuffKind = 'power' | 'energy' | 'guard' | 'haste' | 'crit';
/** `meat` tames a T-Rex. Each player carries one piece at most. `heal`: the healing sphere bosses drop. */
export type PickupKind = 'health' | 'heal' | 'spread' | 'laser' | 'plasma' | 'rail' | 'storm' | 'omega' | 'life' | 'meat' | BuffKind;
