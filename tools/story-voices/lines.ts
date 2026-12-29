/** Prints every line of the picture-and-text scenes as JSON, for ../stage-videos/voices.py. Scenes that have a video are spoken in it. */
import { STORY, isVideo, storyLine, type Speaker } from '@sgmo/shared';

const CAST: Record<Speaker, string> = { narrator: 'NARRADOR', commander: 'COMANDANTE', gael: 'GAEL', gilbertito: 'GILBERTITO', nebula: 'NEBULA', unknown: 'DESCONOCIDA' };
/** Written in capitals for the eye; the voice would spell them out. */
const spoken = (text: string) => text === text.toUpperCase()
  ? text[0] + text.slice(1).toLowerCase()
  : text.replace(/\p{Lu}{4,}/gu, (w) => w[0] + w.slice(1).toLowerCase()).replace('Super GMO', 'Súper Ge Eme O');

console.log(JSON.stringify(Object.entries(STORY.es.scenes).filter(([id]) => !isVideo(id)).flatMap(([id, { lines }]) =>
  lines.map((raw, i) => { const { who, text } = storyLine(raw); return { id: `${id}-${i + 1}`, who: CAST[who], text: spoken(text) }; }))));
