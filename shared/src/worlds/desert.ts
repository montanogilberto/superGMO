import { defineWorld } from './define.ts';
import { HEAD, boss, charger, exploder, flyer, objective, shooter } from './enemies.ts';

export const desert = defineWorld({
  id: 'desert', difficulty: 2, threat: 1.12,
  enemies: {
    raider: shooter({ speed: 3.2, cooldown: 1.5, head: HEAD }), scorpion: charger({ hp: 65, height: 1.2 }), vulture: flyer({ altitude: 3.4, speed: 4.2 }), scarab: exploder(),
    pumpjack: objective({ hp: 480 }),
    sandworm: boss({ hp: 5000, radius: 1.9, height: 4.8, speed: 1.6, moves: ['rain', 'slam', 'ring', 'summon'], minions: ['scarab', 'vulture'] }),
  },
  hazards: {
    pool: { look: 'quicksand', damage: 0, slow: 0.35, w: 4, d: 3.4 },
    push: { look: 'sandstorm', vx: -2, vz: 0.6, air: true, w: 13, d: 14 },
    strike: { look: 'shell', damage: 17, radius: 2, delay: 1.2 },
  },
  levels: [
    { seed: 41, zones: ['raider x2 | scarab x3', 'scorpion raider x2 | vulture x2 scarab x2', 'scarab x3 raider | scorpion x2'], pools: 3 },
    { seed: 42, zones: ['scorpion x2 | raider x3', 'pumpjack raider x2 | scarab x4', 'vulture x3 | scorpion raider x2'], pools: 3, pushes: 1 },
    { seed: 43, zones: ['scarab x4 | raider x2 vulture', 'scorpion x2 raider | vulture x3', 'pumpjack scorpion raider | scarab x4 raider'], pools: 3, pushes: 2 },
    { seed: 44, zones: ['raider x3 | scorpion x2 scarab x2', 'pumpjack vulture x2 raider | scarab x4', 'scorpion x3 | raider x3', 'vulture x3 scarab x2 | raider x2 scorpion x2'], pools: 4, pushes: 2, strikeEvery: 6 },
    { seed: 45, zones: ['raider x3 | scarab x4', 'scorpion x2 vulture x2 | raider x3', 'sandworm'], pools: 4, pushes: 1 },
  ],
  reward: { ammo: 0.25 },
});
