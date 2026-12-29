/**
 * Two real Chrome windows talk to each other, with a tone in place of each microphone.
 *   npx tsx e2e/voice.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { startMatch } from './menu.ts';

const PORT = Number(process.env.E2E_PORT ?? 28030);
const URL_ = `http://localhost:${PORT}`;
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };

// No STUN: both windows are on this computer.
const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), STORY: 'off', VOICE_STUN_URLS: '' } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];

async function open(o: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...o });
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen');
    // A tone instead of the microphone: Chrome's own fake device never answers on some Macs.
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = new AudioContext();
      const tone = audio.createOscillator();
      const out = audio.createMediaStreamDestination();
      tone.connect(out);
      tone.start();
      await audio.resume();
      return out.stream;
    };
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12_000);
  p.on('pageerror', (e) => errors.push(e.message));
  // This script cuts the network on purpose: the retries that fail meanwhile are expected.
  p.on('console', (m) => { if ((m.type() === 'error' && !/Failed to load|ERR_INTERNET_DISCONNECTED/.test(m.text())) || m.text().includes('[voice]')) errors.push(m.text()); });
  return p;
}
const see = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/voice-${name}.png` });
const status = (p: Page, value: string, ms = 8000) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="voice"][data-status="${value}"]`).waitFor({ timeout: ms }).then(() => true, () => false);
const hears = (p: Page, slot: number, ms = 6000) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="voice-mark-${slot}"].is-speaking`).waitFor({ timeout: ms }).then(() => true, () => false);
const both = async (a: Promise<boolean>, b: Promise<boolean>) => (await Promise.all([a, b])).every(Boolean);

try {
  const p1 = await open();
  await p1.goto(URL_);
  await startMatch(p1, 'online');
  const code = await p1.getByTestId('invite-code').innerText();
  const p2 = await open({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p2.goto(`${URL_}/join/${code}`);
  await p2.getByTestId('join').click();
  await see(p2, 'voice-toggle').waitFor();
  await shot(p1, '1-off');

  await see(p1, 'voice-toggle').click();
  check(await status(p1, 'waiting'), 'the first player to turn voice on waits for the other');
  await see(p2, 'voice-mark-0').waitFor();
  await shot(p2, '2-teammate-in');
  await see(p2, 'voice-toggle').click();
  check(await both(status(p1, 'on'), status(p2, 'on')), 'both windows connect');
  check(await both(hears(p1, 1), hears(p2, 0)), 'each player receives the sound of the other');
  await p1.setViewportSize({ width: 844, height: 390 });
  await p1.waitForTimeout(300);
  const start = (await see(p1, 'start').boundingBox())!;
  check(start.y + start.height <= 390, 'a host on a sideways phone sees the start button without scrolling');
  await shot(p1, '3-host-phone');
  await p1.setViewportSize({ width: 1280, height: 720 });
  await shot(p1, '3-connected'); await shot(p2, '3-connected-phone');

  await see(p1, 'ready').click(); await see(p2, 'ready').click();
  await p1.waitForFunction(() => document.querySelectorAll('[data-ready="true"]').length === 2);
  await see(p1, 'start').click();
  for (const p of [p1, p2]) await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });
  check(await both(status(p1, 'on'), status(p2, 'on')) && await both(hears(p1, 1), hears(p2, 0)), 'the call goes on when the match starts');
  await shot(p1, '4-match'); await shot(p2, '4-match-phone');

  await p2.setViewportSize({ width: 390, height: 844 });
  await p2.waitForTimeout(400);
  await shot(p2, '4-match-portrait');
  await p2.setViewportSize({ width: 844, height: 390 });

  await p1.keyboard.press('KeyV');
  await p2.locator('.ion-page:not(.ion-page-hidden) [data-testid="voice-mark-0"][data-voice="muted"]').waitFor({ timeout: 4000 });
  await p2.waitForTimeout(1200);
  check(!await hears(p2, 0, 2500), 'V mutes: the other player stops receiving sound');
  await see(p1, 'voice-toggle').click();
  check(await hears(p2, 0), 'the button brings the sound back');
  await p1.keyboard.press('Space');
  await p1.waitForTimeout(400);
  check(await see(p1, 'voice-mark-0').getAttribute('data-voice') === 'on', 'jumping after using the button does not press it again');

  await p2.reload();
  check(await status(p1, 'waiting'), 'a player who reloads leaves the voice chat');
  await see(p2, 'voice-toggle').waitFor({ timeout: 20_000 });
  await p2.locator('.ion-page:not(.ion-page-hidden) [data-testid="voice-toggle"]:not([disabled])').click();
  check(await both(status(p1, 'on'), status(p2, 'on')) && await both(hears(p1, 1), hears(p2, 0)), 'and can turn voice on again');

  // The network of one player is cut: the page keeps its microphone and returns to the call by itself.
  await p1.context().setOffline(true);
  await p1.evaluate(() => undefined);
  check(await status(p2, 'waiting', 20_000), 'losing the connection ends the call');
  await p1.context().setOffline(false);
  check(await both(status(p1, 'on', 25_000), status(p2, 'on', 25_000)) && await both(hears(p1, 1), hears(p2, 0)), 'the call returns by itself with the connection');

  await see(p2, 'voice-leave').click();
  check(await status(p2, 'off') && await status(p1, 'waiting'), 'hanging up ends the call for both');

  const p3 = await open();
  await p3.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError')); });
  await p3.goto(URL_);
  await startMatch(p3, 'online');
  const code2 = await p3.getByTestId('invite-code').innerText();
  const p4 = await open();
  await p4.goto(`${URL_}/join/${code2}`);
  await p4.getByTestId('join').click();
  await see(p3, 'voice-toggle').click();
  await p3.locator('ion-toast').first().waitFor({ timeout: 4000 });
  check(await status(p3, 'off'), 'without permission it explains why and stays off');
  await shot(p3, '5-denied');
  check(errors.length === 0, `no errors in the page ${errors.slice(0, 3).join(' | ')}`);
} catch (e) { console.error(e); console.error(errors); for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await shot(p, `failed-${i}`).catch(() => undefined); process.exitCode = 1; } finally { await browser.close(); server.kill(); }
