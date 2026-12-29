/**
 * Picks each warrior in the menu and plays with him in real Chrome windows, in both camera modes: running, crouching, lying down, climbing.
 *   npx tsx e2e/characters.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { prepareMatch } from './menu.ts';

const PORT = 28045;
const URL_ = `http://localhost:${PORT}`;
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), STORY: 'off' } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;

async function play(character: 'grom' | 'zul', mode: 'side' | 'shoulder'): Promise<void> {
  const who = `${character} ${mode}`;
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: mode === 'side' ? 2 : 1 });
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (/model not available/.test(m.text()) || (m.type() === 'error' && !/Failed to load/.test(m.text()))) errors.push(m.text()); });
  const shot = async (name: string) => {
    const at = (await dbg(p))?.players?.[0]?.head;
    const [w, h] = mode === 'side' ? [200, 200] : [460, 460];
    const clip = at && { x: Math.min(1280 - w, Math.max(0, (at.x + 1) * 640 - w / 2)), y: Math.min(720 - h, Math.max(0, (1 - at.y) * 360 - h * 0.28)), width: w, height: h };
    await p.screenshot({ path: `${OUT}/characters-${character}-${mode}-${name}.png`, clip });
  };
  await p.goto(URL_);
  await prepareMatch(p, 'solo', { character, level: 'bootcamp', mode });
  await p.getByTestId('wizard-back').click(); await p.getByTestId('wizard-back').click();
  await p.screenshot({ path: `${OUT}/characters-${character}-${mode}-0-menu.png` });
  await p.getByTestId('wizard-next').click(); await p.getByTestId('wizard-next').click();
  await p.getByTestId('wizard-start').click();
  await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });
  await sleep(800);
  const start = await dbg(p);
  check(start.players[0].character === character, `${who}: the match starts with him`);
  await shot('1-stand');
  await p.keyboard.down('KeyC'); await sleep(600); await shot('2-crouch'); await p.keyboard.up('KeyC');
  const prone = (want: boolean) => p.waitForFunction((w) => (window as any).sgmo().players[0].prone === w, want, { timeout: 8000 }).then(() => true, () => false);
  await p.keyboard.press('KeyZ', { delay: 60 });
  check(await prone(true), `${who}: lies down`);
  await sleep(800);
  await shot('3-prone');
  await p.keyboard.press('KeyZ', { delay: 60 });
  check(await prone(false), `${who}: gets up`);

  // Runs to the first climbing wall.
  const [forwards, near, far] = mode === 'side' ? ['KeyD', 'KeyS', 'KeyW'] : ['KeyW', 'KeyD', 'KeyA'];
  const held = new Set<string>();
  const hold = async (...want: string[]) => {
    for (const k of [...held]) if (!want.includes(k)) { held.delete(k); await p.keyboard.up(k); }
    for (const k of want) if (!held.has(k)) { held.add(k); await p.keyboard.down(k); }
  };
  let ran = false;
  let climbed = false;
  const end = Date.now() + 40_000;
  while (!climbed && Date.now() < end) {
    const d = await dbg(p);
    const { x, z, y } = d.me;
    if (!ran && x > 7) { ran = true; await shot('4-run'); }
    if (d.players[0].climbing && y > 0.9) { climbed = true; await shot('5-climb'); break; }
    const want = x < 25.5 ? 4.5 : x < 31 ? -4.5 : 0;
    const keys = x > 21.5 && x < 31 && Math.abs(want - z) > 1 ? [] : [forwards!];
    if (want - z > 0.5) keys.push(near!); else if (want - z < -0.5) keys.push(far!);
    if ([13, 18, 35].some((b) => b > x && b - x < 2)) keys.push('Space');
    await hold(...keys);
    await sleep(30);
  }
  await hold();
  const { me } = await dbg(p);
  check(ran && climbed, `${who}: runs and climbs (x ${me.x.toFixed(1)}, z ${me.z.toFixed(1)}, y ${me.y.toFixed(1)})`);
  await ctx.close();
}

// Two windows at a time: with four, the game runs too slowly to steer.
const results = [];
for (const mode of ['side', 'shoulder'] as const) results.push(...await Promise.allSettled([play('grom', mode), play('zul', mode)]));
for (const r of results) if (r.status === 'rejected') check(false, `crashed: ${String((r.reason as Error).message).slice(0, 300)}`);
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
await browser.close();
server.kill();
