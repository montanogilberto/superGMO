/** Measures the recorded voices of the scenes and writes shared/src/story/voices.ts, so the server waits for each one. `npm run make:voices:times` */
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';

const DIR = 'client/src/assets/voices';
const seconds = (file: string) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `${DIR}/${file}`], { encoding: 'utf8' }));
const rows = readdirSync(DIR).filter((f) => f.endsWith('.mp3')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((f) => `  '${f.slice(0, -4)}': ${seconds(f).toFixed(2)},`);
writeFileSync('shared/src/story/voices.ts', `/** Seconds that each spoken line lasts, by \`<scene>-<line>\`. Written by tools/story-voices/times.ts: do not edit. */\nexport const VOICE_SECONDS: Readonly<Record<string, number>> = {\n${rows.join('\n')}\n};\n`);
console.log(`${rows.length} voices`);
