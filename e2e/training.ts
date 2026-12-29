/**
 * Runs the army training in real Chrome windows, one per camera mode: hurdles, walls, fight, and the result with its time.
 *   npx tsx e2e/training.ts    needs `npm run build`, or E2E_URL pointing to a running game
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { prepareMatch } from './menu.ts';

const PORT = Number(process.env.E2E_PORT ?? 28020);
const REMOTE = process.env.E2E_URL?.replace(/\/$/, '');
const URL_ = REMOTE ?? `http://localhost:${PORT}`;
const OUT = process.env.E2E_OUT ?? 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const server = REMOTE ? null : spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), STORY: 'off' } });
if (server) await new Promise<void>((r) => server.stdout!.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;

async function enter(mode: 'side' | 'shoulder'): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  await p.goto(URL_);
  await prepareMatch(p, 'solo', { level: 'bootcamp', mode });
  await p.screenshot({ path: `${OUT}/training-${mode}-0-menu.png` });
  await p.getByTestId('wizard-start').click();
  await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });
  return p;
}

async function train(mode: 'side' | 'shoulder', whole: boolean): Promise<void> {
  const p = await enter(mode);
  const shot = (name: string) => p.screenshot({ path: `${OUT}/training-${mode}-${name}.png` });
  const [right, near, far] = mode === 'side' ? ['KeyD', 'KeyS', 'KeyW'] : ['KeyW', 'KeyD', 'KeyA'];
  const held = new Set<string>();
  const hold = async (...want: string[]) => {
    for (const k of [...held]) if (!want.includes(k)) { held.delete(k); await p.keyboard.up(k); }
    for (const k of want) if (!held.has(k)) { held.add(k); await p.keyboard.down(k); }
  };
  const taken = new Set<string>();
  const once = async (name: string) => { if (!taken.has(name)) { taken.add(name); await shot(name); } };
  check((await dbg(p)).level === 'bootcamp', `${mode}: the match opens the training camp`);
  // Measured by the page on every frame: taking a picture pauses this script long enough to miss the top of a wall.
  await p.evaluate(`(() => { window.seen = { top: 0, pending: 0 }; const look = () => { const d = window.sgmo?.(); if (d) { seen.top = Math.max(seen.top, d.me.y); seen.pending = Math.max(seen.pending, d.me.pending); } requestAnimationFrame(look); }; look(); })()`);
  let d = await dbg(p);
  const end = Date.now() + 90_000;
  while (d.phase === 'playing' && Date.now() < end && (whole || d.zone < 2)) {
    const { x, z, y } = d.me;
    if (d.zone === 0 && x > 9) await once('1-run');
    if (d.players[0].climbing && y > 1.2) await once(x < 55 ? '2-climb-ropes' : x < 62 ? '3-climb-net' : '4-climb-last');
    const foes = d.enemies.length > 0;
    if (d.zone === 3 && x > 112) await once('6-stairs');
    if (d.players[0].flag > 0) { await once('7-flag'); if (y === 0) await once('8-fireworks'); }
    if (foes) { await once('5-fight'); await hold('KeyJ', Math.sin(d.tick / 14) > 0 ? near! : far!); }
    else {
      const want = x < 25.5 ? 4.5 : x < 31 ? -4.5 : 0;
      const turning = x > 21.5 && x < 31 && Math.abs(want - z) > 1;
      const keys = turning ? [] : [right!];
      if (want - z > 0.5) keys.push(near!); else if (want - z < -0.5) keys.push(far!);
      if ([13, 18, 35, 94].some((b) => b > x && b - x < 2) || (d.zone === 3 && x > 113)) keys.push('Space');
      await hold(...keys);
    }
    await sleep(30);
    d = await dbg(p);
  }
  await hold();
  const { top, pending } = await p.evaluate(() => (window as any).seen as { top: number; pending: number });
  check(d.zone >= 2, `${mode}: runs the hurdles and climbs every wall (zone ${d.zone}, highest ${top.toFixed(1)} m)`);
  check(top >= 3.7 && pending < 60, `${mode}: gets over the highest wall, with the server keeping up (${pending} inputs waiting at most)`);
  if (whole) {
    check(d.phase === 'victory', `${mode}: wins the fight (${d.phase})`);
    await p.getByTestId('training-time').waitFor({ timeout: 5000 });
    console.log(`info  ${(await p.getByTestId('training-time').innerText()).replace(/\s+/g, ' ')}`);
    check(d.players[0].flag >= 2000, `${mode}: takes the flag high up (${d.players[0].flag} points)`);
    check(await p.getByTestId('prize-0').count() === 1, `${mode}: the result shows the medal`);
    await sleep(700);
    await shot('9-result');
    await p.evaluate(() => { (window as any).sgmo = undefined; }); // the page stops measuring: there is no match to read any more
    await p.getByText('Menú principal').click();
    await p.getByTestId('menu-solo').click();
    const step = () => p.getByTestId('wizard').getAttribute('data-step');
    check(await step() === 'mission', `${mode}: the next game starts at the mission step`);
    await shot('10-next-game');
    await p.getByTestId('wizard-back').click();
    await p.getByTestId('wizard-back').click();
    check(await step() === 'character', `${mode}: going back still lets the player change character`);
    await p.reload();
    await p.getByTestId('menu-online').click();
    check(await step() === 'mission', `${mode}: also after reloading the page`);
  }
  await p.context().close();
}

try {
  await Promise.all([train('side', true), train('shoulder', false)]);
  check(errors.length === 0, `no errors in the page ${errors.slice(0, 3).join(' | ')}`);
} catch (e) { console.error(e); process.exitCode = 1; } finally { await browser.close(); server?.kill(); }
