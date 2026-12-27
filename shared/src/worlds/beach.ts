import { defineWorld } from './define.ts';
import { HEAD, boss, charger, flyer, lobber, objective, shooter } from './enemies.ts';

export const beach = defineWorld({
  id: 'beach', difficulty: 1, threat: 0.98,
  enemies: {
    marine: shooter({ hp: 45, head: HEAD }), crab: charger({ hp: 55 }), gull: flyer({ hp: 26, speed: 4 }), mortar: lobber({ head: HEAD }),
    radar: objective({ hp: 440 }),
    dreadcrab: boss({ hp: 4600, radius: 2.3, height: 3.4, speed: 2.8, moves: ['charge', 'sweep', 'summon', 'slam'], minions: ['crab', 'gull'] }),
  },
  hazards: {
    pool: { look: 'tide', damage: 0, slow: 0.6, w: 5, d: 3.4 },
    pulse: { look: 'mine', damage: 22, w: 2.2, d: 2.2, period: 5, warn: 1, active: 0.4 },
    strike: { look: 'shell', damage: 16, radius: 2, delay: 1.3 },
  },
  levels: [
    { seed: 21, zones: ['marine x2 | crab x2', 'crab marine x2 | gull x3', 'marine x2 crab | crab x2 gull x2'], pools: 3 },
    { seed: 22, zones: ['crab x2 marine | marine x2 gull', 'radar marine x2 | crab x2 gull', 'mortar crab | marine x3 gull'], pools: 3, pulses: 2 },
    { seed: 23, zones: ['gull x3 | marine x2 mortar', 'crab x3 | marine x2 gull x2', 'radar mortar marine | crab x3'], pools: 3, pulses: 4 },
    { seed: 24, zones: ['marine x3 | crab x2 gull', 'radar crab marine | mortar x2', 'gull x3 crab | marine x3', 'crab x3 | mortar marine x2 gull'], pools: 3, pulses: 3, strikeEvery: 6 },
    { seed: 25, zones: ['marine x2 crab | gull x2 mortar', 'crab x3 | marine x3', 'dreadcrab'], pools: 4, pulses: 3 },
  ],
  reward: { lives: 1 },
});
