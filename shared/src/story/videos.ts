import type { Zone } from '../level.ts';

/** The videos between stages (tools/stage-videos), with their length in seconds. A scene that has one is not told with text. */
export const SCENE_SECONDS = { 'jungle-patrol': 18, 'jungle-generator': 15.5, 'jungle-ambush': 15.5, 'jungle-boss': 18, 'jungle-end': 18.5, bootcamp: 18 } as const;
export type VideoId = keyof typeof SCENE_SECONDS;
export const isVideo = (scene: string): scene is VideoId => scene in SCENE_SECONDS;
/** Extra time for the video to start on a slow network, before the match goes on without it. */
export const SCENE_GRACE = 6;

export interface LevelScenes { start: VideoId; /** When the fight of that zone begins. */ zones: Partial<Record<Zone['id'], VideoId>>; end: VideoId | null }
/** By `Level.id`. */
export const LEVEL_SCENES: Readonly<Record<string, LevelScenes | undefined>> = {
  // The Colossus' lair.
  'jungle-5': { start: 'jungle-patrol', zones: { generator: 'jungle-generator', ambush: 'jungle-ambush', boss: 'jungle-boss' }, end: 'jungle-end' },
  // One video for the three tests: stopping before each one would spoil a race against the clock.
  bootcamp: { start: 'bootcamp', zones: {}, end: null },
};
