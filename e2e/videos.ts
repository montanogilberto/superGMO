/**
 * The videos between stages in real Chrome: every file plays with sound, the match waits, and both players must agree to skip.
 *   npx tsx e2e/videos.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { campaignToken, TEST_SECRET } from './campaign.ts';
import { startMatch } from './menu.ts';

const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
/** Two runs at once need different ports. */
const PORT = Number(process.env.E2E_PORT ?? 28040);
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}  (${(performance.now() / 1000).toFixed(1)} s)`); if (!ok) process.exitCode = 1; };
const start = async (port: number, env: object = {}) => {
  const s = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(port), PROGRESS_SECRET: TEST_SECRET, ...env } });
  await new Promise<void>((r) => s.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
  return s;
};
const servers = await Promise.all([start(PORT), start(PORT + 1, { DEBUG_START_ZONE: '99' })]);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
/** The last level of the jungle is the one with videos. */
const token = campaignToken({ world: 'jungle', level: 5 });
async function open(port: number, path = '/', phone = false): Promise<Page> {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((t) => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); localStorage.setItem('sgmo.settings', JSON.stringify({ quality: 'low' })); localStorage.setItem('sgmo.progress', t); }, token);
  const p = await ctx.newPage();
  p.setDefaultTimeout(30_000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(`http://localhost:${port}${path}`);
  return p;
}
const video = (p: Page) => p.getByTestId('stage-video');
const scene = (p: Page) => video(p).getAttribute('data-scene');
const playing = (p: Page) => p.waitForFunction(() => { const v = document.querySelector<HTMLVideoElement>('.stage-video video'); return !!v && v.currentTime > 0.5 && !v.paused && !v.muted && v.volume > 0; });
const phase = (p: Page, want: string) => p.waitForFunction((w) => (window as any).sgmo?.()?.phase === w, want);
const seek = (p: Page, left: number) => p.evaluate((l) => { const v = document.querySelector<HTMLVideoElement>('.stage-video video')!; v.currentTime = v.duration - l; }, left);

try {
  const solo = async () => {
    const p = await open(PORT);
    await startMatch(p, 'solo');
    await playing(p);
    check(await scene(p) === 'jungle-patrol', 'solo: the match opens with the arrival video, with sound');
    await p.evaluate(() => { document.querySelector<HTMLVideoElement>('.stage-video video')!.currentTime = 10; });
    await p.waitForFunction(() => { const v = document.querySelector<HTMLVideoElement>('.stage-video video')!; return v.currentTime > 10.3 && v.readyState > 2; });
    await p.screenshot({ path: `${OUT}/videos-1-arrival.png` });
    await p.reload();
    await video(p).waitFor();
    check(await scene(p) === 'jungle-patrol', 'solo: reloading the page returns to the video');
    await p.waitForFunction(() => document.querySelector<HTMLVideoElement>('.stage-video video')!.currentTime > 0.5);
    await seek(p, 0.7);
    await phase(p, 'playing');
    check(await video(p).count() === 0, 'solo: the match starts when it ends');
    await p.screenshot({ path: `${OUT}/videos-2-playing.png` });
  };

  const boss = async () => {
    const p = await open(PORT + 1, '/', true);
    await startMatch(p, 'solo');
    await phase(p, 'playing');
    await p.keyboard.down('KeyD');
    await video(p).waitFor();
    await p.keyboard.up('KeyD');
    await playing(p);
    check(await scene(p) === 'jungle-boss', 'boss: walking into the arena shows its video');
    check(await p.evaluate(() => document.querySelector<HTMLVideoElement>('.stage-video video')!.currentTime < 6), 'boss: it starts from the beginning');
    await p.screenshot({ path: `${OUT}/videos-3-boss-phone.png` });
    await p.getByTestId('stage-video-skip').click();
    await phase(p, 'playing');
    check(true, 'boss: skipping it starts the fight');
  };

  const pair = async () => {
    const a = await open(PORT);
    await startMatch(a, 'online');
    const code = (await a.getByTestId('invite-code').innerText()).replace(/\s/g, '');
    const b = await open(PORT, '/join');
    await b.locator('[data-testid="code-input"] input').fill(code);
    await b.getByTestId('join').click();
    for (const p of [a, b]) await p.getByTestId('ready').click();
    await a.getByTestId('start').click();
    await Promise.all([playing(a), playing(b)]);
    check(true, 'pair: both watch it');
    await a.getByTestId('stage-video-skip').click();
    await b.getByTestId('skip-votes').waitFor();
    await b.screenshot({ path: `${OUT}/videos-4-vote.png` });
    check(await video(a).count() === 1 && await video(b).count() === 1, 'pair: one vote is not enough');
    await b.getByTestId('stage-video-skip').click();
    await Promise.all([phase(a, 'playing'), phase(b, 'playing')]);
    check(true, 'pair: with both votes the match starts');
  };

  await Promise.all([solo(), boss(), pair()].map((run) => run.catch((e: unknown) => check(false, String(e)))));
  check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); for (const s of servers) s.kill(); }
