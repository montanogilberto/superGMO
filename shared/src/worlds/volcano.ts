import { defineWorld } from './define.ts';
import { HEAD, boss, exploder, flyer, lobber, melee, objective } from './enemies.ts';

export const volcano = defineWorld({
  id: 'volcano', difficulty: 3, threat: 1.24,
  enemies: {
    imp: melee({ hp: 32, speed: 4.4, head: HEAD }), spitter: lobber({ hp: 48 }), ember: flyer({ shot: 10 }), magmite: exploder({ hp: 24 }),
    drill: objective({ hp: 520 }),
    magmatitan: boss({ hp: 5400, radius: 2.2, height: 4.8, speed: 1.9, moves: ['rain', 'slam', 'spiral', 'sweep'] }),
  },
  hazards: {
    pool: { look: 'lava', damage: 22, slow: 0.7, w: 3.4, d: 2.6 },
    pulse: { look: 'geyser', damage: 20, w: 2.2, d: 2.2, period: 4.5, warn: 1, active: 0.8 },
    strike: { look: 'lavabomb', damage: 18, radius: 2, delay: 1.2 },
  },
  levels: [
    { seed: 61, zones: ['imp x4 | spitter x2', 'magmite x3 imp | ember x3', 'imp x3 spitter | magmite x2 ember x2'], pools: 4 },
    { seed: 62, zones: ['ember x2 imp x2 | magmite x3', 'drill imp x2 spitter | ember x3', 'spitter x2 | imp x4 magmite x2'], pools: 4, pulses: 2 },
    { seed: 63, zones: ['magmite x4 | imp x3 ember', 'spitter x2 ember x2 | imp x4', 'drill spitter ember | magmite x3 imp x2'], pools: 5, pulses: 3 },
    { seed: 64, zones: ['imp x4 | spitter ember x2', 'drill magmite x3 | imp x3 spitter', 'ember x3 magmite x2 | spitter x2 imp', 'imp x5 | ember x2 spitter x2'], pools: 5, pulses: 3, strikeEvery: 5.5 },
    { seed: 65, zones: ['imp x3 ember x2 | spitter x2', 'magmite x4 | imp x3 spitter', 'magmatitan'], pools: 4, pulses: 3 },
  ],
  reward: { shield: 0.35 },
});
