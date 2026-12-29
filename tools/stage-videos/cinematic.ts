/**
 * Sound and lines of the opening (art/cinematic_story.py and art/cinematic.py), with the same synthesizer and voices as the stage videos.
 *   npx tsx tools/stage-videos/cinematic.ts <file.pcm>    writes the sound
 *   npx tsx tools/stage-videos/cinematic.ts --lines       prints the lines as JSON, for voices.py and the subtitles of art/cinematic_edit.py
 */
import { writeFileSync } from 'node:fs';
import type { Line, Scene, Sound } from './scenes.ts';
import { soundtrack } from './sound.ts';

const target = process.argv[2];
if (!target) throw new Error('Usage: tsx tools/stage-videos/cinematic.ts <file.pcm> | --lines');
const FPS = 24;
/** Frames of each shot, in the order of the film. They follow SHOTS in art/cinematic_edit.py. */
const STORY = [120, 134, 96, 158, 72, 46, 46, 46, 300, 106];
const JUNGLE = [96, 62, 82, 86, 62, 77, 53, 82];
const starts = (counts: number[]) => counts.map((_, i) => counts.slice(0, i).reduce((a, b) => a + b, 0) / FPS);
const lasts = (counts: number[]) => counts.reduce((a, b) => a + b, 0) / FPS;
const every = (from: number, to: number, step: number, sound: Sound): [number, Sound][] => {
  const all: [number, Sound][] = [];
  for (let t = from; t < to; t += step) all.push([t, sound]);
  return all;
};
const film: Pick<Scene, 'level' | 'cast' | 'shots' | 'title' | 'goal'> = { level: 'jungle', cast: {}, shots: [], title: { from: 0, to: 0, text: '', sub: '' }, goal: { from: 0, label: '', text: '' } };

// A new text needs its voice again: see voices/README.md. Times are seconds of each part.
const TOLD: Line[] = [
  { from: 0.9, to: 5.2, who: 'COMANDANTE', text: 'Año 2089. La humanidad se creía a salvo.' },
  { from: 5.8, to: 10.3, who: 'COMANDANTE', text: 'Entonces llegó Nébula, al mando de la Legión Omega.' },
  { from: 10.9, to: 14.2, who: 'COMANDANTE', text: 'En minutos, las ciudades ardieron.' },
  { from: 14.8, to: 18.9, who: 'COMANDANTE', text: 'Soldados: hay diez núcleos de energía, en diez territorios.' },
  { from: 19, to: 21.4, who: 'COMANDANTE', text: 'Si Nébula los reúne, será el fin.' },
  { from: 21.5, to: 24.1, who: 'GILBERTITO', text: 'Entonces, hay que llegar primero.' },
  { from: 24.4, to: 26.2, who: 'COMANDANTE', text: 'Elijan sus armas.' },
  { from: 28.05, to: 29.9, who: 'GAEL', text: 'Quiero la más grande.' },
  { from: 30.3, to: 35.6, who: 'COMANDANTE', text: 'Diez mundos los esperan. Desde la selva, hasta la última batalla.' },
  { from: 40.2, to: 42.3, who: 'COMANDANTE', text: 'Y al final, Nébula.' },
  { from: 42.5, to: 44.25, who: 'GAEL', text: '¿Listo, primo?' },
  { from: 44.3, to: 46.8, who: 'GILBERTITO', text: 'Siempre. ¡Vamos a terminar con esto!' },
];
const [, FLEET, CITY, BRIEFING, , GUNS, SPREAD, LASER, WORLDS, DOOR] = starts(STORY) as [number, number, number, number, number, number, number, number, number, number];
const story: Scene = {
  ...film, id: 'opening', mood: 'tense', seconds: lasts(STORY), lines: TOLD,
  sounds: [
    [0.4, 'hit'], [FLEET - 0.75, 'riser'], [FLEET, 'hit'], [FLEET + 0.6, 'buzz'], [FLEET + 3, 'boom'],
    [CITY - 0.75, 'riser'], [CITY, 'boom'], [CITY + 1, 'boom'], [CITY + 2.4, 'boom'], ...every(CITY + 0.2, BRIEFING, 0.52, 'step'), [CITY + 1.9, 'alarm'], [CITY + 2.9, 'alarm'],
    [BRIEFING, 'buzz'], [BRIEFING + 1, 'shine'], ...[GUNS, SPREAD, LASER].map((t): [number, Sound] => [t, 'hit']),
    [WORLDS - 0.75, 'riser'], ...every(WORLDS, DOOR - 0.1, 1.25, 'hit'), [WORLDS + 11.25, 'boom'], [DOOR, 'boom'], ...every(DOOR + 0.2, lasts(STORY), 0.49, 'step'),
  ],
};

/** They leave the roars free. */
const FOUGHT: Line[] = [
  { from: 0.5, to: 2.45, who: 'COMANDANTE', text: 'Primer núcleo: la selva.' },
  { from: 2.6, to: 5.8, who: 'COMANDANTE', text: 'Cuidado. Algo enorme los está esperando.' },
  { from: 10, to: 12.2, who: 'GILBERTITO', text: '¡El Coloso de Hierro! Es enorme.' },
  { from: 12.25, to: 13.8, who: 'GAEL', text: 'Empecemos por él.' },
  { from: 15.1, to: 17.3, who: 'COMANDANTE', text: 'La humanidad depende de ustedes.' },
  { from: 18.75, to: 19.75, who: 'GAEL', text: '¡Al ataque!' },
];
const [ARRIVAL, FEET, ROAR, HEROES, TREX, STAND, CLASH, TITLE] = starts(JUNGLE) as [number, number, number, number, number, number, number, number];
const jungle: Scene = {
  ...film, id: 'cinematic', mood: 'danger', seconds: lasts(JUNGLE), lines: FOUGHT,
  sounds: [
    [ARRIVAL + 0.5, 'hit'], ...every(ARRIVAL + 0.72, FEET, 1.44, 'step'),
    ...every(FEET, ROAR, 0.72, 'boom'),
    [ROAR + 0.6, 'riser'], [ROAR + 1.3, 'roar'], [ROAR + 1.4, 'hit'],
    ...every(HEROES, TREX, 0.49, 'step'), [HEROES + 0.1, 'hit'],
    ...every(TREX, STAND, 0.26, 'step'), [TREX + 0.2, 'roar'],
    [STAND + 1.15, 'roar'], ...every(STAND + 0.4, CLASH, 0.26, 'step'),
    ...every(CLASH, CLASH + 1.4, 0.26, 'step'), [CLASH + 0.4, 'roar'], [TITLE - 0.75, 'riser'],
    [TITLE, 'boom'], [TITLE, 'hit'], [TITLE + 0.35, 'shine'],
  ],
};

const parts = [story, jungle];
if (target === '--lines') {
  let start = 0;
  console.log(JSON.stringify(parts.flatMap((part) => {
    const at = start;
    start += part.seconds;
    return part.lines.map((l, i) => ({ who: l.who, text: l.text, from: at + l.from, to: at + l.to, id: `${part.id}-${i + 1}`, room: +(l.to - l.from - 0.05).toFixed(2) }));
  })));
} else writeFileSync(target, Buffer.concat(parts.map(soundtrack)));
