/**
 * Rides the T-Rex in real Chrome windows: classic mode, third person and a phone.
 *   npx tsx e2e/ride.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';

const PORT = 28011;
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), SIMULATE_LATENCY_MS: '60' } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;
const rider = async (p: Page) => (await dbg(p)).players[0];

async function enter(name: string, mode: 'side' | 'shoulder', phone = false): Promise<Page> {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (/error|warning/.test(m.type()) && !/Failed to load|GPU stall|ReadPixels/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await p.goto(`http://localhost:${PORT}`);
  if (mode === 'shoulder') await p.getByTestId('mode-shoulder').click();
  await p.getByTestId('menu-solo').click();
  await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });
  return p;
}
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/ride-${name}.png` });
/** Walks up to the T-Rex in short steps, stopping beside it. */
async function approach(p: Page, [ahead, back, left, right]: [string, string, string, string]) {
  for (let i = 0; i < 60; i++) {
    const { me, mounts: [m] } = await dbg(p);
    const [dx, dz] = [m.x - 1.2 - me.x, m.z + 0.3 - me.z];
    if (Math.abs(dx) < 0.7 && Math.abs(dz) < 0.7) return;
    const key = Math.abs(dz) >= 0.7 ? (dz < 0 ? left : right) : dx > 0 ? ahead : back;
    await p.keyboard.press(key, { delay: Math.min(300, 60 + 70 * Math.max(Math.abs(dx), Math.abs(dz))) });
    await sleep(120);
  }
}

async function side() {
  const p = await enter('side', 'side');
  await sleep(400);
  await shot(p, 'side-1-waiting');
  await approach(p, ['KeyD', 'KeyA', 'KeyW', 'KeyS']);
  await p.getByTestId('ride-hint').waitFor({ timeout: 3000 });
  check(true, 'near the T-Rex, the hint says how to climb on');
  await shot(p, 'side-2-near');
  await p.keyboard.press('KeyE', { delay: 80 });
  await sleep(700);
  check((await rider(p)).riding, 'E climbs on');
  await shot(p, 'side-3-mounted');
  await p.keyboard.down('KeyS'); await sleep(450); await p.keyboard.up('KeyS'); // to the middle of the path
  const a = await dbg(p);
  await p.keyboard.down('KeyD'); await sleep(250); await shot(p, 'side-4-running');
  await p.keyboard.press('Space', { delay: 80 }); await sleep(120); await shot(p, 'side-5-jumping');
  await sleep(500);
  const b = await dbg(p);
  await p.keyboard.up('KeyD');
  check(b.me.x > a.me.x + 4, `it runs (${(b.me.x - a.me.x).toFixed(1)} units)`);
  await p.keyboard.down('KeyJ'); await sleep(500); await shot(p, 'side-6-shooting'); await p.keyboard.up('KeyJ');
  await sleep(500);
  const c = await dbg(p);
  const m = c.mounts.find((k: any) => k.rider === 0);
  check(Math.hypot(m.drawn[0] - c.me.x, m.drawn[2] - c.me.z) < 0.1, 'the T-Rex is drawn under its rider');
  check(c.players[0].head.height > c.me.y + 2.2, `the rider sits on top (head at ${c.players[0].head.height.toFixed(2)})`);
  await p.keyboard.press('KeyE', { delay: 80 });
  await sleep(1200);
  const d = await dbg(p);
  check(!d.players[0].riding && d.mounts[0].rider === -1 && d.me.y < 0.1, 'E gets off and leaves it there');
  await shot(p, 'side-7-off');
}

async function shoulder() {
  const p = await enter('shoulder', 'shoulder');
  await sleep(400);
  await p.mouse.click(640, 360);
  await p.waitForFunction(() => document.pointerLockElement !== null, null, { timeout: 5000 });
  await approach(p, ['KeyW', 'KeyS', 'KeyA', 'KeyD']);
  await shot(p, 'shoulder-1-near');
  await p.keyboard.press('KeyE', { delay: 80 });
  await sleep(1300);
  check((await rider(p)).riding, 'third person: E climbs on');
  await shot(p, 'shoulder-2-mounted');
  await p.keyboard.down('KeyD'); await sleep(500); await p.keyboard.up('KeyD');
  await p.keyboard.down('KeyW'); await sleep(350); await shot(p, 'shoulder-3-running'); await p.keyboard.up('KeyW');
  const { mag } = await dbg(p);
  await p.mouse.down(); await sleep(400); await p.mouse.up(); await sleep(300);
  check((await dbg(p)).mag < mag, 'third person: shoots from the saddle');
}

async function phone() {
  const p = await enter('phone', 'side', true);
  await sleep(400);
  check(await p.getByTestId('ride').count() === 0, 'phone: no button while the T-Rex is far');
  await approach(p, ['KeyD', 'KeyA', 'KeyW', 'KeyS']);
  await p.getByTestId('ride').waitFor({ timeout: 3000 });
  await shot(p, 'phone-1-button');
  await p.getByTestId('ride').tap();
  await p.waitForFunction(() => (window as any).sgmo().players[0].riding, null, { timeout: 3000 }).then(() => check(true, 'phone: the button climbs on'), () => check(false, 'phone: the button climbs on'));
  await sleep(500);
  await shot(p, 'phone-2-mounted');
}

try {
  await Promise.all([side(), shoulder(), phone()].map((run) => run.catch((e: unknown) => { console.error(e); process.exitCode = 1; })));
  check(errors.length === 0, `no browser errors ${errors.slice(0, 5).join(' | ')}`);
} finally {
  await browser.close();
  server.kill();
}
