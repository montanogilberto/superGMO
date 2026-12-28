import { defineWorld } from './define.ts';
import { HEAD, boss, charger, flyer, lobber, objective, shooter, turret } from './enemies.ts';

export const space = defineWorld({
  id: 'space', difficulty: 5, threat: 1.48, gravity: 0.55,
  enemies: {
    cyborg: shooter({ hp: 60, shot: 13, cooldown: 1.5, head: HEAD }), blade: charger({ hp: 60, height: 1.7, windup: 0.6 }), probe: flyer({ hp: 38, speed: 4 }), obelisk: turret({ hp: 120, height: 2.2 }), voidmage: lobber({ hp: 58, head: HEAD }),
    shieldcore: objective({ hp: 620 }),
    overlord: boss({ hp: 6600, radius: 2.2, height: 5, speed: 2.4, moves: ['volley', 'spiral', 'rain', 'charge', 'ring', 'summon'], minions: ['blade', 'probe'] }),
  },
  hazards: {
    push: { look: 'gravity', vx: 0, vz: 2.6, air: true, w: 6, d: 14 },
    pulse: { look: 'laser', damage: 24, w: 1.2, d: 9, period: 4.2, warn: 1, active: 0.7 },
    strike: { look: 'meteor', damage: 20, radius: 2.1, delay: 1.1 },
  },
  levels: [
    { seed: 101, zones: ['cyborg x2 | probe x3', 'blade x2 cyborg | obelisk cyborg', 'probe x2 blade x2 | cyborg x3'], pulses: 2, pushes: 1 },
    { seed: 102, zones: ['blade x3 | cyborg x2 probe', 'shieldcore cyborg x2 | voidmage probe x2', 'obelisk x2 | blade x2 cyborg x2'], pulses: 3, pushes: 1 },
    { seed: 103, zones: ['probe x3 voidmage | cyborg x3', 'obelisk blade x2 | cyborg x2 probe x2', 'shieldcore obelisk cyborg | blade x3'], pulses: 3, pushes: 2 },
    { seed: 104, zones: ['cyborg x3 | blade x2 probe x2', 'shieldcore voidmage cyborg | obelisk blade x2', 'probe x3 cyborg | voidmage x2 cyborg', 'blade x3 | cyborg x3 probe'], pulses: 4, pushes: 2, strikeEvery: 5 },
    { seed: 105, zones: ['cyborg x2 blade x2 | probe x3', 'obelisk voidmage cyborg | blade x2 cyborg x2', 'overlord'], pulses: 2, pushes: 1, strikeEvery: 9 },
  ],
  reward: { lives: 2, armor: 0.1 },
});
