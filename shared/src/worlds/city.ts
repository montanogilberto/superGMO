import { defineWorld } from './define.ts';
import { HEAD, boss, flyer, melee, objective, shooter, turret } from './enemies.ts';

export const city = defineWorld({
  id: 'city', difficulty: 2, threat: 1.05,
  enemies: {
    rioter: melee({ hp: 34, speed: 4.6, head: HEAD }), sniper: shooter({ hp: 40, near: 10, far: 16, shot: 15, windup: 0.8, damage: 15, cooldown: 2.3, head: HEAD }),
    copter: flyer({ hp: 34, altitude: 3.4 }), sentry: turret(),
    jammer: objective({ hp: 460, height: 3.4 }),
    behemoth: boss({ hp: 5000, radius: 2.4, height: 3.2, speed: 1.8, moves: ['volley', 'rain', 'charge', 'sweep'] }),
  },
  hazards: {
    pool: { look: 'fire', damage: 14, slow: 1, w: 2.6, d: 2.2 },
    pulse: { look: 'steam', damage: 14, w: 2, d: 2, period: 4.5, warn: 0.9, active: 1 },
    strike: { look: 'missile', damage: 18, radius: 2, delay: 1.2 },
  },
  levels: [
    { seed: 31, zones: ['rioter x4 | sniper x2', 'sentry rioter x2 | copter x2 sniper', 'rioter x3 sniper | rioter x3 copter'], pulses: 2 },
    { seed: 32, zones: ['rioter x3 | sentry sniper', 'jammer rioter x2 sniper | copter x3', 'sniper x2 rioter x2 | sentry x2 rioter'], pulses: 3, pools: 2 },
    { seed: 33, zones: ['copter x3 | rioter x4', 'sentry x2 sniper | rioter x4', 'jammer sentry copter | sniper x2 rioter x2'], pulses: 3, pools: 3 },
    { seed: 34, zones: ['rioter x4 | copter x2 sniper', 'jammer sentry rioter x2 | sniper x3', 'copter x3 rioter x2 | sentry sniper x2', 'rioter x5 | sniper x2 copter x2'], pulses: 3, pools: 3, strikeEvery: 6 },
    { seed: 35, zones: ['rioter x3 sniper | copter x3', 'sentry x2 rioter x2 | sniper x2 rioter x2', 'behemoth'], pulses: 2, pools: 3 },
  ],
  reward: { armor: 0.08 },
});
