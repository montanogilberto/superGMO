import { defineWorld } from './define.ts';
import { HEAD, boss, flyer, melee, objective, shooter, turret } from './enemies.ts';

export const snow = defineWorld({
  id: 'snow', difficulty: 3, threat: 1.18,
  enemies: {
    wolf: melee({ hp: 28, height: 1.1, speed: 5.2, damage: 11, windup: 0.4 }), trooper: shooter({ hp: 52, head: HEAD }), frostbot: flyer(), icecannon: turret({ hp: 100 }),
    antenna: objective({ hp: 500, height: 3.6 }),
    yeti: boss({ hp: 5200, speed: 2.6, moves: ['slam', 'charge', 'rain', 'summon'], minions: ['wolf', 'wolf'] }),
  },
  hazards: {
    pool: { look: 'deepsnow', damage: 0, slow: 0.45, w: 5, d: 3.6 },
    push: { look: 'blizzard', vx: -2.4, vz: 0, air: true, w: 12, d: 14 },
    strike: { look: 'icicle', damage: 17, radius: 1.8, delay: 1.1 },
  },
  levels: [
    { seed: 51, zones: ['wolf x4 | trooper x2', 'trooper x2 wolf x2 | frostbot x3', 'wolf x3 trooper | icecannon trooper'], pools: 4 },
    { seed: 52, zones: ['trooper x3 | wolf x4', 'antenna trooper wolf x2 | frostbot x2 trooper', 'icecannon wolf x3 | trooper x3'], pools: 3, pushes: 1 },
    { seed: 53, zones: ['frostbot x3 | wolf x4', 'icecannon x2 trooper | wolf x3 frostbot', 'antenna icecannon trooper | wolf x4 trooper'], pools: 3, strikeEvery: 6 },
    { seed: 54, zones: ['wolf x5 | trooper x2 frostbot', 'antenna trooper x2 | wolf x3 frostbot x2', 'icecannon x2 wolf x2 | trooper x3', 'wolf x4 trooper | trooper x2 frostbot x2'], pools: 4, pushes: 2, strikeEvery: 7 },
    { seed: 55, zones: ['trooper x2 wolf x2 | frostbot x3', 'icecannon wolf x3 | trooper x3', 'yeti'], pools: 4, pushes: 1 },
  ],
  reward: { lives: 1 },
});
