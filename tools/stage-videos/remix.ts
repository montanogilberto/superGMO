/** Puts new sound on the videos already filmed, leaving the picture as it is. `npm run make:videos:sound [video ...]` */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SCENES } from './scenes.ts';
import { soundtrack } from './sound.ts';

const wanted = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), 'stage-sound-'));
try {
  for (const scene of SCENES.filter((s) => wanted.length === 0 || wanted.includes(s.id))) {
    const target = `client/src/assets/story/${scene.id}.mp4`;
    const [sound, video] = [join(dir, 'sound.pcm'), join(dir, 'video.mp4')];
    writeFileSync(sound, soundtrack(scene));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', target, '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', sound, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', video]);
    copyFileSync(video, target);
    console.log(target);
  }
} finally { rmSync(dir, { recursive: true }); }
