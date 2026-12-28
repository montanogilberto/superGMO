import type { TextSceneId } from '@sgmo/shared';

/** Pictures and clips are optional: a file named after its scene (docs/story-prompts.md) in assets/story is used as soon as it exists. */
const FILES = import.meta.glob<string>('../../assets/story/*.{jpg,png,webp,mp4,webm}', { eager: true, query: '?url', import: 'default' });
const PREVIEWS = import.meta.glob<string>('../../assets/worlds/*.jpg', { eager: true, query: '?url', import: 'default' });
const byName = (files: Record<string, string>) => new Map(Object.entries(files).map(([path, url]) => [path.split('/').at(-1)!.replace(/\.\w+$/, ''), url]));
const art = byName(FILES);
const previews = byName(PREVIEWS);

export interface Art { url: string; video: boolean }
/** `prologue-2` for its second line, else `prologue`. Endings share `core`. Without art, an intro shows its world; null = the game itself is the background. */
export function artFor(scene: TextSceneId, line: number): Art | null {
  const [world, part] = scene.split('-');
  let url: string | undefined;
  for (let n = line + 1; n > 0 && !url; n--) url = art.get(`${scene}-${n}`);
  url ??= art.get(scene) ?? (part === 'end' ? art.get('core') : undefined) ?? (part === 'intro' ? previews.get(world!) : undefined);
  return url ? { url, video: /\.(mp4|webm)(\?|$)/.test(url) } : null;
}
