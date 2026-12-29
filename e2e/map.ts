/**
 * Walks the world map in real Chrome windows: alone from one world to the other, into a level and back; and two players who must meet on a portal.
 *   npx tsx e2e/map.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { startMatch } from './menu.ts';

const PORT = 28031;
const URL_ = `http://localhost:${PORT}`;
const OUT = process.env.E2E_OUT ?? 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Levels begin at their flag, so the match lasts seconds.
const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), STORY: 'off', DEBUG_START_ZONE: 'flag' } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;
const see = (p: Page, id: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${id}"]`);
const onMap = (p: Page) => p.waitForFunction(() => { const d = (window as any).sgmo?.(); return d?.map === true && d.phase === 'playing'; }, null, { timeout: 40_000 });
const inLevel = (p: Page, level: string) => p.waitForFunction((l) => { const d = (window as any).sgmo?.(); return d && !d.map && d.level === l; }, level, { timeout: 40_000 });
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/map-${name}.png` });

async function open(options: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...options });
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  await p.goto(URL_);
  return p;
}

/** Holds the keys that lead to each point in turn. */
async function walk(p: Page, ...route: [number, number][]): Promise<boolean> {
  const held = new Set<string>();
  const hold = async (want: string[]) => {
    for (const k of [...held]) if (!want.includes(k)) { held.delete(k); await p.keyboard.up(k); }
    for (const k of want) if (!held.has(k)) { held.add(k); await p.keyboard.down(k); }
  };
  const end = Date.now() + 15_000;
  while (route.length && Date.now() < end) {
    const { x, z } = (await dbg(p)).me;
    const [dx, dz] = [route[0]![0] - x, route[0]![1] - z];
    if (Math.hypot(dx, dz) < 0.8) { route.shift(); continue; }
    await hold([...(Math.abs(dx) > 0.4 ? [dx > 0 ? 'KeyD' : 'KeyA'] : []), ...(Math.abs(dz) > 0.4 ? [dz > 0 ? 'KeyS' : 'KeyW'] : [])]);
    await sleep(25);
  }
  await hold([]);
  return route.length === 0;
}
const CAMP: [number, number] = [0, -1];
const ISLET: [number, number] = [15, 4];
const JUNGLE: [number, number] = [33, -2.5];

async function alone(): Promise<void> {
  const p = await open();
  await startMatch(p, 'solo', { level: 'map' });
  await onMap(p);
  await sleep(2200);
  await shot(p, '1-camp');
  check(await see(p, 'map-hint').count() === 1 && await see(p, 'world-card').count() === 0, 'solo: starts beside the training camp, off its portal');
  check(await walk(p, CAMP), 'solo: walks to the first portal');
  await see(p, 'world-card').waitFor({ timeout: 3000 });
  check(await see(p, 'world-card').getAttribute('data-world') === 'bootcamp', 'solo: the portal shows its world');
  await sleep(400); await shot(p, '2-portal');
  await walk(p, [7, 1.6], ISLET);
  await sleep(500); await shot(p, '3-bridge');
  check(await walk(p, [22, 1.6], JUNGLE), 'solo: crosses the bridges to the jungle');
  await see(p, 'world-card').waitFor({ timeout: 3000 });
  await sleep(700); await shot(p, '4-jungle');
  const d = await dbg(p);
  console.log(`info  ${d.draws} draws, ${d.triangles} triangles, ${d.me.pending} inputs waiting`);
  await p.keyboard.press('Space', { delay: 120 });
  await inLevel(p, 'jungle-1');
  check(await p.locator('.stage canvas').count() === 1, 'solo: Space enters the jungle, and the map is gone');
  await sleep(300);
  await p.keyboard.down('KeyD');
  for (let i = 0; i < 80 && (await dbg(p)).phase === 'playing'; i++) { await p.keyboard.press('Space', { delay: 60 }); await sleep(120); }
  await p.keyboard.up('KeyD');
  await see(p, 'to-map').waitFor({ timeout: 8000 });
  await sleep(500); await shot(p, '5-result');
  await see(p, 'to-map').click();
  await onMap(p);
  await sleep(2000);
  const back = await dbg(p);
  check(Math.hypot(back.me.x - JUNGLE[0], back.me.z - JUNGLE[1]) < 4, 'solo: returns to the map beside the jungle');
  await walk(p, JUNGLE);
  check(await see(p, 'world-card').locator('.prize').count() === 1, 'solo: the jungle now shows its medal');
  await sleep(400); await shot(p, '6-medal');
  await walk(p, [36, 0.5], [36, 2], [40, 2.6]);
  await sleep(900); await shot(p, '9-next-island');
  await p.setViewportSize({ width: 390, height: 844 });
  await sleep(900); await shot(p, '10-upright');
  await p.reload();
  await onMap(p);
  check(true, 'solo: reloading the page returns to the map');
  await p.context().close();
}

async function together(): Promise<void> {
  const host = await open();
  await startMatch(host, 'online', { level: 'map' });
  check(/Mapa de mundos/.test(await see(host, 'lobby-level').innerText()), 'two: the lobby says the match begins on the map');
  const code = await see(host, 'invite-code').innerText();
  const guest = await open({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await guest.goto(`${URL_}/join/${code}`);
  await see(guest, 'name-input').locator('input').fill('Beto');
  await see(guest, 'join').click();
  await see(guest, 'ready').click();
  await see(host, 'ready').click();
  await host.waitForFunction(() => document.querySelectorAll('.ion-page:not(.ion-page-hidden) [data-ready="true"]').length === 2);
  await see(host, 'start').click();
  await Promise.all([onMap(host), onMap(guest)]);
  await walk(host, CAMP);
  await see(host, 'world-card').waitFor({ timeout: 3000 });
  check(await see(host, 'enter-world').evaluate((b) => (b as HTMLButtonElement).disabled), 'two: nobody enters without the teammate');
  await host.keyboard.press('Space', { delay: 120 });
  await sleep(1500);
  check((await dbg(host)).map === true, 'two: not with the key either');
  await shot(host, '7-waiting');
  // The guest pushes the stick up and to the left.
  const cdp = await guest.context().newCDPSession(guest);
  const touch = (type: string, x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', 120, 280);
  await touch('touchMove', 104, 215);
  await guest.waitForFunction(() => (window as any).sgmo().portal === 'bootcamp', null, { timeout: 8000 });
  await touch('touchEnd', 0, 0);
  await see(guest, 'world-card').waitFor({ timeout: 3000 });
  await sleep(400); await shot(guest, '8-phone');
  await see(guest, 'enter-world').tap();
  await Promise.all([inLevel(host, 'bootcamp'), inLevel(guest, 'bootcamp')]);
  check(true, 'two: once both are on it, the guest opens the world for both');
  await host.context().close(); await guest.context().close();
}

const end = setTimeout(() => { check(false, 'took too long: is the computer busy?'); server.kill(); void browser.close().finally(() => process.exit(1)); }, 85_000);
try {
  const runs = await Promise.allSettled([alone(), together()]);
  for (const r of runs) if (r.status === 'rejected') { console.error(r.reason); process.exitCode = 1; }
  check(errors.length === 0, `no errors in the page ${errors.slice(0, 3).join(' | ')}`);
} finally { clearTimeout(end); await browser.close(); server.kill(); }
