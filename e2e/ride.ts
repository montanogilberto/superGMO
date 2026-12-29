/**
 * Tames and rides the T-Rex in real Chrome windows, until it dies: classic mode, third person and a phone.
 *   npx tsx e2e/ride.ts [side|shoulder|phone]    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { campaignToken, TEST_SECRET } from './campaign.ts';
import { startMatch } from './menu.ts';

const PORT = Number(process.env.E2E_PORT ?? 28011);
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), STORY: 'off', PROGRESS_SECRET: TEST_SECRET, DEBUG_START_ZONE: '1', SIMULATE_LATENCY_MS: '60' } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;
const rider = async (p: Page) => (await dbg(p)).players[0];

async function enter(name: string, mode: 'side' | 'shoulder', phone = false): Promise<Page> {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((t) => { localStorage.setItem('sgmo.progress', t); localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); }, campaignToken({ world: 'jungle', level: 5 }));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (/error|warning/.test(m.type()) && !/Failed to load|GPU stall|ReadPixels/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await p.goto(`http://localhost:${PORT}`);
  await startMatch(p, 'solo', { mode });
  await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });
  return p;
}
/** Presses E once and waits, up to three seconds, for the rider to be on (or off) the T-Rex. */
async function pressRide(p: Page, on: boolean) {
  await p.keyboard.press('KeyE', { delay: 80 });
  await p.waitForFunction((want) => (window as any).sgmo().players[0].riding === want, on, { timeout: 3000 }).catch(() => {});
  await sleep(on ? 600 : 1200);
}
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/ride-${name}.png` });
type Keys = [ahead: string, back: string, left: string, right: string];
const SIDE: Keys = ['KeyD', 'KeyA', 'KeyW', 'KeyS'];
const SHOULDER: Keys = ['KeyW', 'KeyS', 'KeyA', 'KeyD'];
/** Walks to a place in short steps, first across the path and then along it. */
async function goTo(p: Page, [ahead, back, left, right]: Keys, x: number, z: number) {
  for (let i = 0; i < 90; i++) {
    const { me } = await dbg(p);
    const [dx, dz] = [x - me.x, z - me.z];
    if (Math.abs(dx) < 0.5 && Math.abs(dz) < 0.5) return;
    const across = Math.abs(dz) >= 0.5;
    await p.keyboard.press(across ? (dz < 0 ? left : right) : dx > 0 ? ahead : back, { delay: Math.min(700, 50 + 80 * Math.abs(across ? dz : dx)) });
    await sleep(110);
  }
  throw new Error(`did not reach ${x}, ${z}`);
}
/** Next to the first T-Rex. */
const toMount = async (p: Page, keys: Keys) => { await goTo(p, keys, 37.8, 0); await goTo(p, keys, 37.8, -4.2); };
/** Jumps onto the crate with the nearest meat, from the side of the T-Rex. */
async function getMeat(p: Page, keys: Keys) {
  await goTo(p, keys, 37.8, 0);
  await goTo(p, keys, 27.4, 0);
  for (let i = 0; i < 6 && !(await rider(p)).meat; i++) {
    await p.keyboard.down(keys[1]);
    await p.keyboard.press('Space', { delay: 80 });
    await sleep(260);
    await p.keyboard.up(keys[1]);
    await sleep(700);
  }
}

async function side() {
  const p = await enter('side', 'side');
  await sleep(400);
  await toMount(p, SIDE);
  await p.getByTestId('meat-hint').waitFor({ timeout: 3000 });
  check(await p.getByTestId('ride-hint').count() === 0, 'without meat, the hint asks for it');
  await p.keyboard.press('KeyE', { delay: 80 });
  await sleep(500);
  check(!(await rider(p)).riding, 'without meat, E does not climb on');
  await shot(p, 'side-1-no-meat');
  await goTo(p, SIDE, 37.8, 0); await goTo(p, SIDE, 29, 0);
  await shot(p, 'side-2-meat');
  await getMeat(p, SIDE);
  check((await rider(p)).meat === 1 && await p.getByTestId('meat-0').count() === 1, 'the meat is picked up and shown');
  await toMount(p, SIDE);
  await p.getByTestId('ride-hint').waitFor({ timeout: 3000 });
  await pressRide(p, true);
  const on = await rider(p);
  check(on.riding && on.meat === 0, 'with meat, E climbs on and spends it');
  check(await p.getByTestId('mount-hp-0').getAttribute('data-hp') === '1', 'the T-Rex has its own life bar, full');
  await shot(p, 'side-3-mounted');
  await pressRide(p, false);
  const off = await dbg(p);
  check(!off.players[0].riding && off.mounts[0].rider === -1 && off.me.y < 0.1 && await p.getByTestId('mount-hp-0').count() === 0, 'E gets off and leaves it there');
  await toMount(p, SIDE);
  await pressRide(p, true);
  check((await rider(p)).riding, 'once tame, it needs no more meat');
  const a = await dbg(p);
  await p.keyboard.down('KeyD'); await sleep(300); await shot(p, 'side-4-running');
  await p.keyboard.press('Space', { delay: 80 }); await sleep(200);
  await p.keyboard.up('KeyD');
  const b = await dbg(p);
  check(b.me.x > a.me.x + 4, `it runs (${(b.me.x - a.me.x).toFixed(1)} units)`);
  await sleep(300);
  // Before the enemies come: which of them the cannons killed would decide whether the T-Rex dies later.
  await goTo(p, SIDE, 46, -4.5);
  await p.keyboard.down('KeyJ'); await sleep(120); await shot(p, 'side-5-cannon'); await sleep(700); await shot(p, 'side-6-cannon'); await p.keyboard.up('KeyJ');
  check(await p.getByTestId('hud-0').getAttribute('data-weapon') === 'cannon', 'the weapon shown is its cannons');
  const c = await dbg(p);
  const m = c.mounts.find((k: any) => k.rider === 0);
  check(m && Math.hypot(m.drawn[0] - c.me.x, m.drawn[2] - c.me.z) < 0.1 && c.players[0].head.height > c.me.y + 2.2, 'the T-Rex is drawn under its rider, who sits on top');
  // Standing still in the open, away from the crate that would shield it, it ends up dying.
  await goTo(p, SIDE, 54, 0);
  await p.waitForFunction(() => { const k = (window as any).sgmo().mounts[0]; return !k || k.hp < 130; }, null, { timeout: 60_000 });
  await shot(p, 'side-7-hurt');
  await p.waitForFunction(() => (window as any).sgmo().mounts[0]?.hp === 0, null, { timeout: 60_000, polling: 50 });
  const { hp } = await rider(p);
  await sleep(350); await shot(p, 'side-8-dying');
  await sleep(900); await shot(p, 'side-9-dead');
  check(!(await rider(p)).riding && hp > 0, `it dies and the rider falls off alive (${hp} of life)`);
  await p.waitForFunction(() => !(window as any).sgmo().mounts.some((k: any) => k.key === '0'), null, { timeout: 10_000 });
  check(true, 'the dead T-Rex is gone');
}

async function shoulder() {
  const p = await enter('shoulder', 'shoulder');
  await sleep(400);
  await p.mouse.click(640, 360);
  await p.waitForFunction(() => document.pointerLockElement !== null, null, { timeout: 5000 });
  await getMeat(p, SHOULDER);
  await toMount(p, SHOULDER);
  await shot(p, 'shoulder-1-near');
  await pressRide(p, true);
  check((await rider(p)).riding, 'third person: E climbs on');
  await shot(p, 'shoulder-2-mounted');
  await goTo(p, SHOULDER, 48, -5);
  await goTo(p, SHOULDER, 53, -5);
  const { mag } = await dbg(p);
  await p.mouse.down(); await sleep(150); await shot(p, 'shoulder-3-cannon'); await sleep(900); await p.mouse.up(); await sleep(300);
  check((await dbg(p)).mag === mag && await p.getByTestId('hud-0').getAttribute('data-weapon') === 'cannon', 'third person: fires the cannons, not the rifle');
}

async function phone() {
  const p = await enter('phone', 'side', true);
  await sleep(400);
  await getMeat(p, SIDE);
  check(await p.getByTestId('ride').count() === 0, 'phone: no button while the T-Rex is far');
  await toMount(p, SIDE);
  await p.getByTestId('ride').waitFor({ timeout: 3000 });
  await shot(p, 'phone-1-button');
  await p.getByTestId('ride').tap();
  await p.waitForFunction(() => (window as any).sgmo().players[0].riding, null, { timeout: 3000 }).then(() => check(true, 'phone: the button climbs on'), () => check(false, 'phone: the button climbs on'));
  await sleep(500);
  await shot(p, 'phone-2-mounted');
}

try {
  await Promise.all([side, shoulder, phone].filter((run) => !process.argv[2] || run.name === process.argv[2]).map((run) => run().catch((e: unknown) => { console.error(e); process.exitCode = 1; })));
  check(errors.length === 0, `no browser errors ${errors.slice(0, 5).join(' | ')}`);
} finally {
  await browser.close();
  server.kill();
}
