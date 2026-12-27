import { defineWorld } from './define.ts';
import { HEAD, boss, charger, exploder, flyer, objective, shooter } from './enemies.ts';

export const ocean = defineWorld({
  id: 'ocean', difficulty: 4, threat: 1.36, gravity: 0.5,
  enemies: {
    diver: shooter({ hp: 55, shot: 9, head: HEAD }), shark: charger({ hp: 70, height: 1.3, speed: 3.6 }), jelly: flyer({ hp: 34, speed: 2.2, altitude: 2.6 }), urchin: exploder({ hp: 30, speed: 3.6, damage: 22 }),
    reactor: objective({ hp: 560 }),
    kraken: boss({ hp: 5700, radius: 2.3, speed: 1.5, height: 4.4, moves: ['ring', 'sweep', 'summon', 'rain'], minions: ['urchin', 'jelly'] }),
  },
  hazards: {
    push: { look: 'current', vx: -2.6, vz: 1.2, air: true, w: 9, d: 7 },
    pulse: { look: 'vent', damage: 18, w: 2.4, d: 2.4, period: 4.6, warn: 1, active: 1 },
    strike: { look: 'depthcharge', damage: 19, radius: 2.1, delay: 1.3 },
  },
  levels: [
    { seed: 81, zones: ['diver x2 | jelly x3', 'shark diver x2 | urchin x3', 'jelly x2 diver x2 | shark x2'], pushes: 2, pulses: 2 },
    { seed: 82, zones: ['shark x2 | diver x3', 'reactor diver x2 | jelly x3', 'urchin x3 | shark x2 diver'], pushes: 3, pulses: 2 },
    { seed: 83, zones: ['jelly x3 urchin | diver x3', 'shark x3 | diver x2 jelly x2', 'reactor shark diver | urchin x3 jelly'], pushes: 3, pulses: 4 },
    { seed: 84, zones: ['diver x3 | shark x2 urchin', 'reactor jelly x2 diver | shark x2 diver', 'urchin x4 | diver x3 jelly', 'shark x3 | diver x2 jelly x2'], pushes: 3, pulses: 3, strikeEvery: 5.5 },
    { seed: 85, zones: ['diver x2 shark | jelly x3', 'urchin x3 diver | shark x2 diver', 'kraken'], pushes: 2, pulses: 3 },
  ],
  reward: { armor: 0.08 },
});
