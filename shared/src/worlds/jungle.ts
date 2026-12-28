import type { Level } from '../level.ts';
import { defineWorld } from './define.ts';
import { boss, flyer, melee, objective, shooter } from './enemies.ts';

/** The Iron Colossus' lair, laid out by hand. */
const COLOSSUS: Pick<Level, 'length' | 'boxes' | 'zones' | 'mounts'> = {
  length: 150,
  // After the patrol, and more before the boss for whoever lost theirs. The meat is in the zone before each pair.
  mounts: [{ x: 39, z: -4.5 }, { x: 39, z: 4.5 }, { x: 106, z: -4.5 }, { x: 106, z: 4.5 }],
  boxes: [
    { x: 11, z: -3, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 13, z: 3.5, w: 5, d: 1, h: 0.8, look: 'log' },
    { x: 25, z: 0, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 27, z: -4.5, w: 4, d: 2.4, h: 1.8, look: 'ruin' },
    { x: 30, z: 4, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 42, z: -1, w: 1, d: 5, h: 0.8, look: 'log' },
    { x: 46, z: 4.5, w: 4, d: 2.4, h: 1.8, look: 'ruin' },
    { x: 56, z: -3.5, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 58, z: 3.5, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 74, z: 1, w: 5, d: 1, h: 0.8, look: 'log' },
    { x: 78, z: -4.5, w: 4, d: 2.4, h: 1.8, look: 'ruin' },
    { x: 90, z: 2.5, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 95, z: -2.5, w: 3, d: 2, h: 1, look: 'ruin' },
    { x: 109, z: 0, w: 1, d: 6, h: 0.8, look: 'log' },
    { x: 124, z: -4.5, w: 2, d: 2, h: 1, look: 'ruin' },
    { x: 124, z: 4.5, w: 2, d: 2, h: 1, look: 'ruin' },
  ],
  zones: [
    {
      id: 'patrol', triggerX: 16, gateX: 36,
      waves: [['grunt', 'grunt', 'grunt'], ['grunt', 'gunner', 'grunt', 'gunner']],
      pickups: [{ kind: 'spread', x: 27, z: -4.5 }, { kind: 'meat', x: 25, z: 0 }, { kind: 'meat', x: 30, z: 4 }],
    },
    {
      id: 'generator', triggerX: 50, gateX: 68,
      waves: [['generator', 'gunner', 'grunt', 'grunt'], ['gunner', 'gunner', 'drone'], ['grunt', 'grunt', 'grunt', 'drone']],
      pickups: [{ kind: 'health', x: 46, z: 4.5 }],
    },
    {
      id: 'ambush', triggerX: 84, gateX: 102,
      waves: [['drone', 'drone', 'grunt', 'grunt'], ['gunner', 'gunner', 'drone', 'drone'], ['grunt', 'grunt', 'grunt', 'gunner', 'gunner']],
      pickups: [{ kind: 'laser', x: 78, z: -4.5 }, { kind: 'health', x: 93, z: 4 }, { kind: 'meat', x: 90, z: 2.5 }, { kind: 'meat', x: 95, z: -2.5 }],
    },
    {
      id: 'boss', triggerX: 120, gateX: 147,
      waves: [['boss']],
      pickups: [{ kind: 'health', x: 112, z: -4 }, { kind: 'spread', x: 112, z: 4 }, { kind: 'life', x: 115, z: 0 }],
    },
  ],
};

/** Its soldiers are the small monsters of client/src/game/monster.ts: wider than people, and with the head lower. */
const MONSTER = { radius: 0.6, head: { from: 1.25, radius: 0.32 } };

export const jungle = defineWorld({
  id: 'jungle', difficulty: 1, threat: 0.9,
  enemies: { grunt: melee(MONSTER), gunner: shooter(MONSTER), drone: flyer(), generator: objective(), boss: boss() },
  hazards: {
    pool: { look: 'mud', damage: 0, slow: 0.5, w: 4, d: 3 },
    strike: { look: 'shell', damage: 14, radius: 1.8, delay: 1.3 },
  },
  levels: [
    { seed: 11, zones: ['grunt x3 | grunt x2 gunner', 'grunt x3 | gunner x2', 'grunt x2 gunner | grunt x4'], pools: 2 },
    { seed: 12, zones: ['grunt x3 | gunner x2 grunt', 'generator grunt x2 | gunner x2 grunt', 'drone x2 | grunt x3 gunner'], pools: 3 },
    { seed: 13, zones: ['drone x2 grunt x2 | gunner x2', 'grunt x4 | drone x2 gunner', 'generator gunner x2 | grunt x3 drone x2'], pools: 4 },
    { seed: 14, zones: ['grunt x3 gunner | drone x3', 'generator gunner grunt x2 | gunner x2 drone', 'grunt x4 | gunner x3', 'drone x3 grunt x2 | gunner x2 grunt x3'], pools: 3, strikeEvery: 7 },
    { seed: 15, zones: [], pools: 3, custom: COLOSSUS },
  ],
  reward: { weapon: 'spread' },
  trex: true,
});
