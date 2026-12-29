import { defineWorld } from './define.ts';
import { boss, charger, flyer, melee, objective, shooter, turret } from './enemies.ts';

export const factory = defineWorld({
  id: 'factory', difficulty: 4, threat: 1.3,
  enemies: {
    welder: melee({ hp: 48, speed: 3.6, damage: 14 }), riveter: shooter({ hp: 55, shot: 12 }), hoverbot: flyer({ hp: 36 }), gantry: turret({ hp: 110 }), roller: charger({ hp: 55, radius: 0.6, height: 1.2, windup: 0.6 }),
    assembler: objective({ hp: 540 }),
    forgemaster: boss({ hp: 5600, speed: 1.9, height: 5, moves: ['spiral', 'volley', 'summon', 'charge'], minions: ['welder', 'hoverbot'] }),
  },
  hazards: {
    pool: { look: 'acid', damage: 18, slow: 0.7, w: 3, d: 2.4 },
    push: { look: 'conveyor', vx: -3, vz: 0, air: false, w: 9, d: 3 },
    pulse: { look: 'press', damage: 28, w: 2.6, d: 2.6, period: 4, warn: 1, active: 0.5 },
  },
  levels: [
    { seed: 71, zones: ['welder x3 | riveter x2', 'roller x2 riveter | hoverbot x3', 'welder x3 gantry | riveter x2 roller'], pushes: 3, pulses: 2 },
    { seed: 72, zones: ['roller x3 | riveter x2 hoverbot', 'assembler welder x2 riveter | roller x2 hoverbot', 'gantry x2 | welder x4'], pushes: 3, pulses: 3 },
    { seed: 73, zones: ['hoverbot x3 | welder x3', 'gantry roller x2 | riveter x3', 'assembler gantry riveter | welder x2 roller x2'], pushes: 4, pulses: 3, pools: 2 },
    { seed: 74, zones: ['welder x4 | riveter x2 roller', 'assembler roller x2 hoverbot | riveter x3', 'gantry x2 welder x2 | hoverbot x3', 'roller x3 | welder x3 riveter x2'], pushes: 4, pulses: 4, pools: 2 },
    { seed: 75, zones: ['riveter x2 welder x2 | roller x2 hoverbot', 'gantry welder x2 | riveter x2 hoverbot x2', 'forgemaster'], pushes: 3, pulses: 3 },
  ],
  reward: { weapon: 'laser' },
});
