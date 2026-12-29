/**
 * Full screen in real Chrome: the button and the F key open and close it, and turning a phone sideways opens it, also over the videos.
 *   npx tsx e2e/fullscreen.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { campaignToken, TEST_SECRET } from './campaign.ts';
import { startMatch } from './menu.ts';

const PORT = 28070;
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), PROGRESS_SECRET: TEST_SECRET } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
/** The last level of the jungle is the one with videos. */
const token = campaignToken({ world: 'jungle', level: 5 });
async function open(o: BrowserContextOptions, before?: () => void): Promise<Page> {
  const p = await (await browser.newContext(o)).newPage();
  p.setDefaultTimeout(12_000);
  p.on('pageerror', (e) => errors.push(e.message));
  await p.addInitScript((t) => { localStorage.setItem('sgmo.progress', t); }, token);
  if (before) await p.addInitScript(before);
  await p.goto(`http://localhost:${PORT}`);
  return p;
}
const see = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);
/** In a video, the button of the video and not the one of the game under it. */
const button = (p: Page, over = '') => p.locator(`.ion-page:not(.ion-page-hidden) ${over} [data-testid="fullscreen"]`).last();
const becomes = (p: Page, on: boolean) => p.waitForFunction((x) => (document.fullscreenElement !== null) === x, on, { timeout: 3000 }).then(() => true, () => false);
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/fullscreen-${name}.png` });

async function desktop(): Promise<void> {
  const p = await open({ viewport: { width: 1280, height: 720 } });
  await button(p).click();
  check(await becomes(p, true), 'opening video: the button opens it');
  await shot(p, 'opening');
  await see(p, 'opening-skip').click();
  await see(p, 'menu-solo').waitFor();
  const spoken = () => button(p).evaluate((b) => b.shadowRoot!.querySelector('button')!.getAttribute('aria-label'));
  check(await button(p).getAttribute('data-on') === 'true' && await spoken() === 'Salir de pantalla completa', `menu: stays open, and the button offers to close it (${await spoken()})`);
  await shot(p, 'menu');
  await button(p).click();
  check(await becomes(p, false), 'menu: the button closes it');
  await p.waitForTimeout(200);
  check(await spoken() === 'Pantalla completa', `menu: then it offers to open it (${await spoken()})`);
  await startMatch(p, 'solo', { mode: 'shoulder' });
  await see(p, 'stage-video').waitFor({ timeout: 60_000 });
  await button(p, '.stage-video').click();
  check(await becomes(p, true), 'stage video: the button opens it');
  await shot(p, 'stage-video');
  await see(p, 'stage-video-skip').click();
  await see(p, 'aim-hint').waitFor({ timeout: 60_000 });
  await shot(p, 'game');
  await button(p).click();
  check(await becomes(p, false), 'game: the button closes it');
  await p.mouse.click(640, 360);
  await p.waitForFunction(() => document.pointerLockElement !== null);
  await p.keyboard.press('KeyF');
  check(await becomes(p, true), 'game: F opens it while the mouse is captured');
  await p.keyboard.press('KeyF');
  check(await becomes(p, false), 'game: F closes it');
  await p.context().close();
}

/** `strict`: the browser refuses until there is a touch, as some do. */
async function phone(strict: boolean): Promise<void> {
  const name = strict ? 'phone that wants a touch' : 'phone';
  const p = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, strict ? () => {
    const real = Element.prototype.requestFullscreen;
    let touched = false;
    addEventListener('pointerup', () => { touched = true; }, true);
    Element.prototype.requestFullscreen = function (o) { return touched ? real.call(this, o) : Promise.reject(new TypeError('no touch')); };
  } : undefined);
  const cdp = await p.context().newCDPSession(p);
  const turn = (sideways: boolean) => cdp.send('Emulation.setDeviceMetricsOverride', { width: sideways ? 844 : 390, height: sideways ? 390 : 844, deviceScaleFactor: 2, mobile: true, screenOrientation: sideways ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
  // Playwright's own screenshots undo the turn.
  const shot = async (_: Page, n: string) => writeFileSync(`${OUT}/fullscreen-${n}.png`, Buffer.from((await cdp.send('Page.captureScreenshot')).data, 'base64'));
  await see(p, 'opening-start').waitFor();
  await turn(false);
  if (!strict) await p.touchscreen.tap(195, 700);
  await turn(true);
  if (strict) {
    check(!await becomes(p, true), `${name}: turning alone is refused`);
    await p.touchscreen.tap(420, 200);
  }
  check(await becomes(p, true), `${name}: turning it sideways over the video opens it`);
  await shot(p, strict ? 'phone-touch' : 'phone-video');
  await turn(false);
  check(await becomes(p, false), `${name}: turning it back closes it`);
  if (strict) {
    await p.reload(); await see(p, 'opening-start').waitFor();
    await turn(true); await p.waitForTimeout(300);
    await button(p).tap();
    check(await becomes(p, true) && await p.waitForTimeout(500).then(() => becomes(p, true)), `${name}: if that touch is on the button, it opens once and stays`);
  } else {
    await see(p, 'opening-skip').tap();
    await see(p, 'menu-solo').waitFor(); await shot(p, 'phone-menu');
    await startMatch(p, 'solo', { mode: 'shoulder' });
    await see(p, 'stage-video').waitFor({ timeout: 60_000 });
    await turn(true);
    check(await becomes(p, true), `${name}: also over a stage video`);
    await see(p, 'stage-video-skip').tap();
    await p.waitForFunction(() => !document.querySelector('.stage-video') && !document.querySelector('.center-loader'), null, { timeout: 60_000 });
    await shot(p, 'phone-game');
    await button(p).tap();
    check(await becomes(p, false), `${name}: the button closes it while sideways`);
    await turn(false); await p.waitForTimeout(400); await shot(p, 'phone-game-upright');
  }
  await p.context().close();
}

for (const [name, run] of [['desktop', desktop], ['phone', () => phone(false)], ['strict phone', () => phone(true)]] as const) {
  await run().catch((e: Error) => check(false, `${name} crashed: ${e.message.split('\n').slice(0, 4).join(' ')}`));
}
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
server.kill();
