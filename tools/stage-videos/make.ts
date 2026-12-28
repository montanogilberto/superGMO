/**
 * Films the videos shown between stages, with the game's own 3D engine, and saves them in client/src/assets/story/.
 *   npm run make:videos             all of them
 *   npm run make:videos jungle-end  only that one
 *   STILLS=1 npm run make:videos    a contact sheet in e2e/artifacts instead, to check the framing quickly
 *   npm run make:videos:sound       only the voices, music and effects of the videos already filmed; takes seconds
 * Needs Google Chrome and ffmpeg. Texts use fonts that come with macOS.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { campaignToken, TEST_SECRET } from '../../e2e/campaign.ts';
import { startMatch } from '../../e2e/menu.ts';
import { SCENE_SECONDS } from '@sgmo/shared';
import { SCENES } from './scenes.ts';
import { soundtrack } from './sound.ts';

const PORT = 28910;
const FPS = 24;
const BUILD = 'node_modules/stage-videos-build';
const OUT = 'client/src/assets/story';
const SHEETS = 'e2e/artifacts';
const stills = !!process.env.STILLS;
/** Videos filmed at the same time. */
const TOGETHER = 3;
const wanted = process.argv.slice(2);
const scenes = SCENES.filter((s) => wanted.length === 0 || wanted.includes(s.id));
if (scenes.length === 0) throw new Error(`unknown video; there are: ${SCENES.map((s) => s.id).join(', ')}`);
for (const { id, seconds } of SCENES) if ((SCENE_SECONDS as Record<string, number>)[id] !== seconds) throw new Error(`${id}: write its ${seconds} seconds in shared/src/story/videos.ts`);
mkdirSync(SHEETS, { recursive: true });

const director = (await build({ entryPoints: ['tools/stage-videos/director.ts'], bundle: true, write: false, format: 'iife', target: 'es2022' })).outputFiles[0]!.text;
const server = spawn('node', ['--import', 'tsx', 'server/src/index.ts'], { env: { ...process.env, PORT: String(PORT), CLIENT_DIR: BUILD, STORY: 'off', PROGRESS_SECRET: TEST_SECRET }, stdio: ['ignore', 'pipe', 'inherit'] });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
  const film = async (scene: typeof SCENES[number]) => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    page.on('pageerror', (e) => console.log(e.message));
    await page.addInitScript((progress) => {
      localStorage.setItem('sgmo.progress', progress);
      localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen');
      localStorage.setItem('sgmo.settings', JSON.stringify({ quality: 'high', volume: 0, music: 0 }));
    }, campaignToken({ world: 'jungle', level: 5 }));
    // The free camera needs the third-person jungle, which has trees on both sides.
    await page.route('**/api/rooms', (r) => r.continue({ postData: JSON.stringify({ ...r.request().postDataJSON(), name: 'Cine', mode: 'shoulder', training: scene.level === 'bootcamp' }) }));
    // The game uses simple figures when a model takes too long to load, which a busy computer can cause: never film those.
    let missing = '';
    page.on('console', (m) => { if (m.text().includes('model not available')) missing = m.text(); });
    for (let attempt = 1; ; attempt++) {
      missing = '';
      await page.goto(`http://localhost:${PORT}`);
      await page.evaluate(() => sessionStorage.clear());
      await page.reload();
      await startMatch(page, 'solo');
      await page.waitForFunction(() => 'sgmoEngine' in window, null, { timeout: 60_000 });
      if (!missing) break;
      if (attempt === 3) throw new Error(`${scene.id}: ${missing}`);
    }
    await page.addScriptTag({ content: director });
    const frames = await page.evaluate((id) => (window as any).film(id) as number, scene.id);
    const shoot = async (i: number) => Buffer.from((await page.evaluate((n) => (window as any).frame(n) as string, i)).split(',')[1]!, 'base64');

    const sound = `${BUILD}/${scene.id}.pcm`;
    const target = stills ? `${SHEETS}/video-${scene.id}.jpg` : `${OUT}/${scene.id}.mp4`;
    if (!stills) writeFileSync(sound, soundtrack(scene));
    const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', ...(stills
      ? ['-vf', 'scale=426:-1,tile=4x5', '-frames:v', '1', '-q:v', '3', target]
      : ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', sound, '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-maxrate', '1800k', '-bufsize', '3600k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '112k', '-shortest', '-movflags', '+faststart', target])], { stdio: ['pipe', 'inherit', 'inherit'] });
    ffmpeg.stdin.on('error', () => { /* it closes early once the contact sheet is full */ });
    const closed = once(ffmpeg, 'close');
    for (let i = 0; i < frames; i++) {
      // The contact sheet shows one frame per second; the ones between only have to happen.
      if (stills && i % FPS !== 0) { await page.evaluate((n) => { (window as any).frame(n, false); }, i); continue; }
      if (!ffmpeg.stdin.write(await shoot(i))) await Promise.race([once(ffmpeg.stdin, 'drain'), closed]);
    }
    ffmpeg.stdin.end();
    const [code] = await closed;
    if (code !== 0) throw new Error(`ffmpeg failed on ${scene.id}`);
    rmSync(sound, { force: true });
    console.log(target);
    await page.context().close();
  };
  const queue = [...scenes];
  await Promise.all(Array.from({ length: TOGETHER }, async () => { for (let next = queue.shift(); next; next = queue.shift()) await film(next); }));
} finally { await browser.close(); server.kill(); }
