/**
 * The opening cinematic in real Chrome: waits for a tap, plays with sound, can be skipped, replayed, and never delays a guest.
 *   npx tsx e2e/opening.ts    needs `npm run build`, or E2E_URL pointing to a running game
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { startMatch } from './menu.ts';

const PORT = Number(process.env.E2E_PORT ?? 28030);
const REMOTE = process.env.E2E_URL?.replace(/\/$/, '');
const URL_ = REMOTE ?? `http://localhost:${PORT}`;
const OUT = process.env.E2E_OUT ?? 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };

const server = REMOTE ? null : spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT) } });
if (server) await new Promise<void>((r) => server.stdout!.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors: string[] = [];
async function open(path = '/', o: BrowserContextOptions = {}): Promise<Page> {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, ...o })).newPage();
  p.setDefaultTimeout(10_000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(URL_ + path);
  return p;
}
const opening = (p: Page) => p.getByTestId('opening');
const playing = (p: Page) => p.waitForFunction(() => { const v = document.querySelector('video'); return !!v && v.currentTime > 0.5 && !v.paused && !v.muted && v.volume > 0; });
const menu = (p: Page) => p.getByTestId('menu-solo').waitFor();

try {
  let p = await open();
  await p.getByTestId('opening-start').waitFor();
  await p.screenshot({ path: `${OUT}/opening-1-start.png` });
  check(await p.getByTestId('menu-solo').count() === 0, 'first visit opens on the cinematic, not on the menu');
  await p.getByTestId('opening-start').click();
  await playing(p);
  check(true, 'one tap plays it with sound');
  await p.evaluate(() => { document.querySelector('video')!.currentTime = 11; });
  await p.waitForFunction(() => document.querySelector('video')!.currentTime > 11.3);
  await p.screenshot({ path: `${OUT}/opening-2-playing.png` });
  await p.evaluate(() => document.querySelector('video')!.pause());
  await p.getByTestId('opening-start').click();
  await playing(p);
  check(true, 'a paused cinematic can be continued');
  await p.evaluate(() => { const v = document.querySelector('video')!; v.currentTime = v.duration - 1; });
  await menu(p);
  check(await opening(p).count() === 0, 'the menu follows when it ends');
  await p.screenshot({ path: `${OUT}/opening-3-menu.png` });
  await p.reload();
  await p.getByTestId('opening-start').waitFor();
  check(await p.getByTestId('menu-solo').count() === 0, 'every visit starts with the cinematic');
  await p.getByTestId('opening-skip').click();
  await menu(p);
  await startMatch(p, 'solo');
  await p.getByTestId('hud-0').waitFor({ timeout: 60_000 });
  await p.reload();
  await p.getByTestId('hud-0').waitFor({ timeout: 60_000 });
  check(await opening(p).count() === 0, 'recovering a match does not show it');
  const again = await open();
  await again.getByTestId('opening-skip').click();
  await menu(again);
  await again.getByTestId('menu-code').click();
  await again.getByTestId('join').waitFor();
  await again.goBack();
  await menu(again);
  check(await opening(again).count() === 0, 'coming back to the menu in the same visit does not repeat it');
  await again.context().close();
  await p.context().close();
  p = await open();
  await p.getByTestId('opening-skip').click();
  await menu(p);
  await p.getByTestId('menu-opening').click();
  await playing(p);
  check(true, 'the menu button replays it at once');
  await p.keyboard.press('Escape');
  await menu(p);
  check(true, 'Escape skips it');

  const phone = await open('/', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.getByTestId('opening-start').waitFor();
  await phone.screenshot({ path: `${OUT}/opening-4-phone.png` });
  await phone.getByTestId('opening-skip').click();
  await menu(phone);
  await phone.screenshot({ path: `${OUT}/opening-5-phone-menu.png` });
  check(true, 'it can be skipped without watching');

  const guest = await open('/join');
  await guest.getByTestId('join').waitFor();
  check(await opening(guest).count() === 0, 'a guest goes straight to the invitation');

  const broken = await (await browser.newContext()).newPage();
  await broken.route('**/*.mp4', (r) => r.abort());
  await broken.goto(URL_);
  await menu(broken);
  check(true, 'if the video cannot load, the menu opens anyway');
  check(errors.length === 0, `no page errors ${errors.join(' | ')}`);
} catch (e) { check(false, String(e)); } finally { await browser.close(); server?.kill(); }
