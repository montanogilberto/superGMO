import type { LevelId, Zone } from './level.ts';

/** The videos between stages (tools/stage-videos), with their length in seconds. */
export const SCENE_SECONDS = { 'jungle-patrol': 18, 'jungle-generator': 15.5, 'jungle-ambush': 15.5, 'jungle-boss': 18, 'jungle-end': 18.5, bootcamp: 18 } as const;
export type SceneId = keyof typeof SCENE_SECONDS;
/** Extra time for the video to start on a slow network, before the match goes on without it. */
export const SCENE_GRACE = 6;

interface LevelScenes { start: SceneId; /** When the fight of that zone begins. */ zones: Partial<Record<Zone['id'], SceneId>>; end: SceneId | null }
export const LEVEL_SCENES: Readonly<Record<LevelId, LevelScenes>> = {
  jungle: { start: 'jungle-patrol', zones: { generator: 'jungle-generator', ambush: 'jungle-ambush', boss: 'jungle-boss' }, end: 'jungle-end' },
  // One video for the three tests: stopping before each one would spoil a race against the clock.
  bootcamp: { start: 'bootcamp', zones: {}, end: null },
};
