/** How an enemy thinks. The server has one routine per brain; a world only chooses brains and numbers. */
export type Brain = 'melee' | 'shooter' | 'flyer' | 'lobber' | 'charger' | 'exploder' | 'turret' | 'objective' | 'boss';
export type BossMove = 'volley' | 'sweep' | 'slam' | 'summon' | 'charge' | 'rain' | 'ring' | 'spiral';

export interface EnemyDef {
  brain: Brain;
  hp: number; radius: number; height: number; speed: number; score: number;
  damage: number;
  /** Speed of its bullets. */
  shot: number;
  /** Keeps its distance to the target between these two. */
  near: number; far: number;
  /** Seconds of warning before an attack, and between attacks. */
  windup: number; cooldown: number;
  /** `shoulder` mode: where the head is, for those that have one: from this height up, this far from the centre. */
  head: { from: number; radius: number } | null;
  /** Height at which it flies. */
  altitude: number;
  /** Boss only: attack order, and who comes to help (calm, angry). */
  moves: readonly BossMove[];
  minions: readonly [string, string] | null;
}

const make = (base: Partial<EnemyDef> & Pick<EnemyDef, 'brain'>) => (o: Partial<EnemyDef> = {}): EnemyDef => ({
  hp: 30, radius: 0.5, height: 1.7, speed: 3, score: 100, damage: 10, shot: 10, near: 7, far: 12, windup: 0.5, cooldown: 1.7, head: null, altitude: 0, moves: [], minions: null, ...base, ...o,
});

/** Head of every human-shaped enemy: they share one skeleton. */
export const HEAD = { from: 1.34, radius: 0.32 };

/** Runs at the players and strikes. */
export const melee = make({ brain: 'melee', speed: 3.8, damage: 12, windup: 0.45, cooldown: 1.1 });
/** Keeps its distance; alternates low shots (jump) and high shots (crouch). */
export const shooter = make({ brain: 'shooter', hp: 45, speed: 2.6, score: 150, damage: 12 });
/** Flies over obstacles and shoots down. */
export const flyer = make({ brain: 'flyer', radius: 0.6, height: 0.8, speed: 3.2, score: 150, damage: 9, shot: 9, near: 5, far: 8, cooldown: 1.8, altitude: 3 });
/** Bombs the spot where a player stands. */
export const lobber = make({ brain: 'lobber', hp: 45, speed: 2.2, score: 180, damage: 16, near: 8, far: 14, windup: 0.6, cooldown: 2.8 });
/** Takes aim, then dashes in a straight line. */
export const charger = make({ brain: 'charger', hp: 60, radius: 0.7, height: 1.4, speed: 2.8, score: 180, damage: 16, windup: 0.7, cooldown: 2 });
/** Runs up and blows itself up. */
export const exploder = make({ brain: 'exploder', hp: 20, radius: 0.45, height: 1, speed: 4.6, score: 120, damage: 20, windup: 0.55 });
/** Never moves. Bursts of three. */
export const turret = make({ brain: 'turret', hp: 90, radius: 0.7, height: 1.6, speed: 0, score: 200, damage: 9, shot: 11, windup: 0.7, cooldown: 2.4 });
/** What a "generator" zone asks to destroy. Harmless. */
export const objective = make({ brain: 'objective', hp: 420, radius: 1.3, height: 3, speed: 0, score: 500 });
export const boss = make({ brain: 'boss', hp: 4800, radius: 2, height: 4.6, speed: 2.2, score: 5000, damage: 12, shot: 12, moves: ['volley', 'slam', 'sweep', 'summon'] });
