/** Prints every spoken line as JSON, for voices.py. `room`: seconds it may last without reaching the next one. */
import { SCENES } from './scenes.ts';

console.log(JSON.stringify(SCENES.flatMap(({ id, lines, goal }) => lines.map((l, i) => ({ id: `${id}-${i + 1}`, who: l.who, text: l.text, room: +((lines[i + 1]?.from ?? goal.from) - l.from - 0.12).toFixed(2) })))));
