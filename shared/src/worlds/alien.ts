import { defineWorld } from './define.ts';
import { HEAD, boss, exploder, flyer, lobber, melee, objective, shooter } from './enemies.ts';

export const alien = defineWorld({
  id: 'alien', difficulty: 5, threat: 1.42, gravity: 0.75,
  enemies: {
    stalker: melee({ hp: 42, height: 1.9, speed: 4.8, head: HEAD }), acolyte: shooter({ hp: 55, shot: 11, head: HEAD }), seer: flyer({ hp: 38 }), larva: exploder({ hp: 24, speed: 5 }), sporecaster: lobber({ hp: 55 }),
    hive: objective({ hp: 580 }),
    hivequeen: boss({ hp: 5900, radius: 2.2, height: 4.6, moves: ['spiral', 'summon', 'ring', 'rain'], minions: ['larva', 'seer'] }),
  },
  hazards: {
    pool: { look: 'slime', damage: 16, slow: 0.55, w: 3.6, d: 2.8 },
    pulse: { look: 'spores', damage: 18, w: 2.8, d: 2.8, period: 5, warn: 1.1, active: 1.2 },
    strike: { look: 'plasma', damage: 19, radius: 2, delay: 1.1 },
  },
  levels: [
    { seed: 91, zones: ['stalker x3 | acolyte x2', 'larva x4 | seer x2 acolyte', 'stalker x2 sporecaster | larva x3 acolyte'], pools: 4 },
    { seed: 92, zones: ['acolyte x3 | larva x4', 'hive stalker x2 acolyte | seer x3', 'sporecaster x2 | stalker x3 larva x2'], pools: 3, pulses: 3 },
    { seed: 93, zones: ['seer x3 | stalker x3', 'sporecaster acolyte x2 | larva x4', 'hive sporecaster seer | acolyte x2 stalker x2'], pools: 4, pulses: 3 },
    { seed: 94, zones: ['larva x4 | acolyte x3', 'hive stalker x2 seer | sporecaster x2 larva', 'seer x3 acolyte | stalker x4', 'acolyte x2 sporecaster | larva x3 stalker x2'], pools: 4, pulses: 3, strikeEvery: 5 },
    { seed: 95, zones: ['stalker x2 acolyte x2 | larva x4', 'sporecaster x2 seer | stalker x3 acolyte', 'hivequeen'], pools: 4, pulses: 2 },
  ],
  reward: { ammo: 0.25, shield: 0.15 },
});
