import type { Mission, WorldId } from '../level.ts';
import { LEVELS_PER_WORLD, WORLDS } from '../worlds/index.ts';
import { en } from './en.ts';
import { es } from './es.ts';
import type { VideoId } from './videos.ts';
import { VOICE_SECONDS } from './voices.ts';

export * from './videos.ts';
export { VOICE_SECONDS } from './voices.ts';

/** Told with pictures and text. */
export type TextSceneId = 'prologue' | 'team' | 'epilogue' | 'credits' | 'signal' | `${WorldId}-${'intro' | 'boss' | 'end'}`;
export type SceneId = TextSceneId | VideoId;
export type Speaker = 'narrator' | 'commander' | 'gael' | 'gilbertito' | 'nebula' | 'unknown';
export interface StoryLine { who: Speaker; text: string }

/** Every line is `speaker:text`; see es.ts for the speakers. */
export interface StoryText {
  scenes: Record<TextSceneId, { title: string; lines: readonly string[] }>;
  /** For each level: what they say on arrival, and before the third zone. */
  radio: Record<WorldId, readonly (readonly [readonly string[], readonly string[]])[]>;
}
export const STORY: Readonly<Record<'es' | 'en', StoryText>> = { es, en };

const SPEAKERS: Record<string, Speaker> = { '-': 'narrator', C: 'commander', G: 'gael', B: 'gilbertito', N: 'nebula', '?': 'unknown' };
export function storyLine(raw: string): StoryLine {
  const who = SPEAKERS[raw[0]!];
  if (!who || raw[1] !== ':') throw new Error(`story line without a speaker: "${raw}"`);
  return { who, text: raw.slice(2) };
}

/** Time to read a line, in seconds. */
export const readingTime = (raw: string): number => Math.max(2.6, 1.3 + (raw.length - 2) / 17);
/** Silence after a spoken line; it also covers the time its recording takes to arrive. */
const VOICE_PAUSE = 0.7;
/** The server times each line for its voice and for the slower language, because the two players may not read the same one. */
export const lineSeconds = (scene: TextSceneId, line: number): number =>
  Math.max((VOICE_SECONDS[`${scene}-${line + 1}`] ?? 0) + VOICE_PAUSE, ...Object.values(STORY).map((s) => readingTime(s.scenes[scene].lines[line] ?? '')));

/** Shown before the level starts. */
export function openingScenes({ world, level }: Mission): TextSceneId[] {
  if (level !== 1) return [];
  return world === WORLDS[0]!.id ? ['prologue', 'team', `${world}-intro`] : [`${world}-intro`];
}
/** Shown after the level is won. */
export function closingScenes({ world, level }: Mission): TextSceneId[] {
  if (level !== LEVELS_PER_WORLD) return [];
  return world === WORLDS.at(-1)!.id ? [`${world}-end`, 'epilogue', 'credits', 'signal'] : [`${world}-end`];
}
