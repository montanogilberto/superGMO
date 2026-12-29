import { withFlag } from './finale.ts';
import type { Level } from './level.ts';
import { findLevel } from './worlds/index.ts';

const ACROSS = 14;
/** Army training: run over the hurdles, climb the walls, then fight. */
export const BOOTCAMP: Level = withFlag({
  id: 'bootcamp',
  gravity: 1,
  threat: 1,
  hazards: [],
  strike: null,
  mounts: [], // training is done on foot
  length: 112,
  halfWidth: 7,
  spawnX: 3,
  boxes: [
    // Run: hurdles to jump, and walls to go around.
    { x: 13, z: 0, w: 0.8, d: ACROSS, h: 0.8, look: 'log' },
    { x: 18, z: 0, w: 0.8, d: ACROSS, h: 0.8, look: 'log' },
    { x: 24, z: -2.5, w: 1, d: 9, h: 2.4, look: 'ruin' },
    { x: 29, z: 2.5, w: 1, d: 9, h: 2.4, look: 'ruin' },
    { x: 35, z: 0, w: 0.8, d: ACROSS, h: 0.8, look: 'log' },
    // Climb: each one higher than the last.
    { x: 50, z: 0, w: 1.2, d: ACROSS, h: 2.6, look: 'ropes', climb: true },
    { x: 58, z: 0, w: 3, d: ACROSS, h: 3.2, look: 'net', climb: true },
    { x: 67, z: 0, w: 1.2, d: ACROSS, h: 3.8, look: 'ropes', climb: true },
    // Fight: cover.
    { x: 84, z: -3, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 87, z: 3, w: 2, d: 2, h: 1, look: 'crate' },
    { x: 94, z: 0, w: 1, d: 5, h: 0.8, look: 'log' },
  ],
  zones: [
    { id: 'run', triggerX: 7, gateX: 42, finishX: 40, waves: [], pickups: [] },
    { id: 'climb', triggerX: 44, gateX: 75, finishX: 73, waves: [], pickups: [] },
    {
      id: 'fight', triggerX: 80, gateX: 109,
      waves: [['grunt', 'grunt'], ['grunt', 'gunner', 'grunt'], ['gunner', 'gunner', 'grunt', 'grunt']],
      pickups: [{ kind: 'health', x: 78, z: 4 }],
    },
  ],
});

/** What a room is playing: training, which is not part of the campaign, or a level of it. */
export const playedLevel = (s: { training: boolean; world: string; level: number }): Level | null => (s.training ? BOOTCAMP : findLevel(s.world, s.level));
