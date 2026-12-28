/**
 * Plays the third-person mode in a real Chrome window: mouse capture, view-relative movement, sprint, crosshair and reload.
 *   npx tsx e2e/shoulder.ts    needs `npm run build`, or E2E_URL pointing to a running game
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { confirmMatch, prepareMatch, startMatch } from './menu.ts';

const PORT = Number(process.env.E2E_PORT ?? 28010);
const REMOTE = process.env.E2E_URL?.replace(/\/$/, '');
const URL_ = REMOTE ?? `http://localhost:${PORT}`;
const OUT = process.env.E2E_OUT ?? 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const server = REMOTE ? null : spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, STORY: 'off', PORT: String(PORT) } });
if (server) await new Promise<void>((r) => server.stdout!.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/shoulder-${name}.png` });

async function open(phone: boolean): Promise<Page> {
  const ctx = await browser.newContext(phone ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(m.text()); });
  return p;
}
/** Waits until the server says the player lies down, or stands. False if it never happens. */
const lying = (p: Page, want: boolean) => p.waitForFunction((w) => (window as any).sgmo().players[0].prone === w, want, { timeout: 4000 }).then(() => true, () => false);
const playing = (p: Page) => p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });

async function enter(phone: boolean): Promise<Page> {
  const p = await open(phone);
  await p.goto(URL_);
  await prepareMatch(p, 'solo', { mode: 'shoulder' });
  await shot(p, phone ? 'phone-0-menu' : '0-menu');
  await confirmMatch(p, 'solo');
  await playing(p);
  return p;
}

async function desktop(): Promise<void> {
  const p = await enter(false);
  check((await dbg(p)).mode === 'shoulder', 'the match starts in third person');
  await sleep(500);
  check(await p.getByTestId('aim-hint').isVisible(), 'the hint explains how to aim');
  await shot(p, '1-start');
  let mx = 640; let my = 360;
  const turn = async (dx: number, dy: number) => { mx += dx; my += dy; await p.mouse.move(mx, my); };
  await p.mouse.click(mx, my);
  await p.waitForFunction(() => document.pointerLockElement !== null, null, { timeout: 5000 });
  check((await dbg(p)).mag === 30, 'the first click captures the mouse without firing');
  await p.getByTestId('aim-hint').waitFor({ state: 'detached' });

  // First, at the start, where no enemy can interrupt.
  const speed = async () => { const x = (await dbg(p)); await sleep(500); const y = await dbg(p); return Math.hypot(y.me.x - x.me.x, y.me.z - x.me.z) / ((y.tick - x.tick) / 30); };
  const tall = (await dbg(p)).players[0].head;
  await p.keyboard.down('KeyC'); await sleep(700);
  const low = (await dbg(p)).players[0].head;
  await shot(p, '1b-crouch');
  await p.keyboard.up('KeyC'); await sleep(500);
  const again = (await dbg(p)).players[0].head;
  check(tall.height - low.height > 0.35 && tall.y - low.y > 0.1 && Math.abs(again.height - tall.height) < 0.05,
    `C crouches, also as seen on screen (head ${tall.height.toFixed(2)} -> ${low.height.toFixed(2)} m, screen ${tall.y.toFixed(2)} -> ${low.y.toFixed(2)})`);

  await p.keyboard.press('KeyZ', { delay: 60 }); await lying(p, true); await sleep(900);
  const flat = (await dbg(p)).players[0];
  await shot(p, '1c-prone');
  await p.keyboard.down('KeyW'); await sleep(200);
  const crawl = await speed();
  await shot(p, '1d-crawl');
  await p.keyboard.up('KeyW');
  await p.keyboard.press('KeyZ', { delay: 60 }); await lying(p, false); await sleep(900);
  const up = (await dbg(p)).players[0];
  check(flat.prone && flat.head.height < low.height - 0.2 && crawl > 0.5 && crawl < 2 && !up.prone && Math.abs(up.head.height - tall.height) < 0.05,
    `Z lies down, crawls and gets up (head ${flat.head.height.toFixed(2)} m, ${crawl.toFixed(1)} m/s)`);

  // The way straight ahead of the start is free of obstacles.
  await p.keyboard.down('KeyW'); await sleep(100);
  const walk = await speed();
  await p.keyboard.down('ShiftLeft'); await sleep(100);
  const run = await speed();
  await p.keyboard.up('ShiftLeft');
  check(run > walk * 1.3, `Shift sprints (${walk.toFixed(1)} -> ${run.toFixed(1)} m/s)`);
  await p.keyboard.up('KeyW');

  const yaw0 = (await dbg(p)).look.yaw;
  await turn(300, 0); await sleep(100);
  check((await dbg(p)).look.yaw > yaw0 + 0.3, 'moving the mouse right turns right');
  const a = await dbg(p);
  await p.keyboard.down('KeyW'); await sleep(500); await p.keyboard.up('KeyW'); await sleep(250);
  const b = await dbg(p);
  check(Math.abs(Math.atan2(b.me.z - a.me.z, b.me.x - a.me.x) - a.look.yaw) < 0.12, 'W walks towards where the player looks');
  await shot(p, '2-turned');
  await turn(-300, 0); await sleep(100);

  const still = (await dbg(p)).look.pitch;
  await p.mouse.down(); await sleep(900);
  const lifted = (await dbg(p)).look.pitch;
  await p.mouse.up(); await sleep(900);
  const settled = (await dbg(p)).look.pitch;
  check(lifted > still + 0.02 && Math.abs(settled - still) < 0.01, `recoil lifts the aim and settles again (${still.toFixed(3)} -> ${lifted.toFixed(3)} -> ${settled.toFixed(3)})`);
  await p.keyboard.press('KeyR', { delay: 80 });
  await p.getByTestId('reloading').waitFor({ timeout: 1500 });
  await shot(p, '4-reloading');
  await p.waitForFunction(() => (window as any).sgmo().mag === 30, null, { timeout: 4000 });
  check(true, 'R reloads, showing its progress');
  await p.keyboard.press('KeyG', { delay: 60 }); await sleep(450);
  const thrown = await dbg(p);
  await shot(p, '2b-grenade');
  await sleep(1650);
  const after = await dbg(p);
  check(thrown.grenades === 2 && thrown.flying === 1 && after.flying === 0, 'G throws a grenade that flies and explodes');

  await p.evaluate(() => {
    (window as any).marks = { hit: 0, head: 0, kill: 0 };
    new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n instanceof HTMLElement && n.dataset.testid === 'hit') { const { marks } = window as any; const kill = n.className.includes('kill'); const head = n.dataset.head === 'true'; if (kill) marks.kill++; if (head) marks.head++; if (!kill && !head) marks.hit++; } }).observe(document.body, { childList: true, subtree: true });
  });
  // Fights like a person: brings the nearest enemy to the crosshair with the mouse, then fires.
  let aimedShots = 0; let kills = 0; let last = 0; let pics = 0; let mags = 30; let marked = false;
  // It ends as soon as every mark has been seen. A headshot that also kills shows as a kill, so the other kind can take a while.
  const end = Date.now() + 60_000;
  await p.keyboard.up('KeyW');
  // Gunners first: they are the ones it shoots in the head, and there may be only one.
  const rank = (e: any) => e.d - (e.kind === 'gunner' ? 100 : 0);
  const headshots = () => p.evaluate(() => (window as any).marks.head as number);
  while (Date.now() < end && (kills < 6 || await headshots() === 0)) {
    const d = await dbg(p);
    if (d.phase !== 'playing') break;
    kills = Math.max(kills, Math.round(d.score / 100));
    if (d.mag < mags) aimedShots += mags - d.mag;
    mags = d.mag;
    const near = d.enemies.map((e: any) => ({ ...e, d: Math.hypot(e.x - d.me.x, e.z - d.me.z), bearing: Math.atan2(e.z - d.me.z, e.x - d.me.x) })).sort((q: any, w: any) => rank(q) - rank(w))[0];
    if (!near) { await p.mouse.up(); await turn(-d.look.yaw / 0.0023, 0); await p.keyboard.down('KeyW'); await sleep(60); continue; }
    await p.keyboard.up('KeyW');
    const off = Math.atan2(Math.sin(near.bearing - d.look.yaw), Math.cos(near.bearing - d.look.yaw));
    if (Math.abs(off) > 0.6) await turn(off / 0.0023, 0);
    else {
      const k = Math.tan(Math.PI / 6);
      // `screen` is the chest. Gunners keep their distance, so there is time to aim at the head. One headshot may kill them: it counts as both.
      const lift = near.kind === 'gunner' ? 0.6 / near.d : 0;
      await turn(Math.atan(near.screen.x * k * (1280 / 720)) / 0.0023, -(Math.atan(near.screen.y * k) + lift) / 0.0023);
      const [okX, okY] = lift ? [0.15 / near.d, 0.25 / near.d] : [0.08, 0.12];
      if (Math.abs(near.screen.x) < okX && Math.abs(near.screen.y + Math.tan(lift) / k) < okY) { await p.mouse.down(); if (pics > 0 && !marked && await p.getByTestId('hit').count()) { marked = true; await shot(p, '3-hit'); } if (Date.now() - last > 2500 && pics < 3) { last = Date.now(); await shot(p, `3-fight-${++pics}`); } } else await p.mouse.up();
    }
    await sleep(35);
  }
  await p.mouse.up();
  const marks = await p.evaluate(() => (window as any).marks);
  check(marks.hit > 0 && marks.head > 0 && marks.kill > 0, `hits, headshots and kills are marked on the crosshair (${JSON.stringify(marks)})`);
  check(kills >= 3, `aiming with the crosshair defeats enemies (score ${last ? (await dbg(p)).score : 0}, ${aimedShots} rounds seen)`);
  const fps = await p.evaluate<number>(`new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 1500) r(n / 1.5); else requestAnimationFrame(f); }; requestAnimationFrame(f); })`);
  const g = await dbg(p);
  console.log(`info  ${fps.toFixed(0)} fps, ${g.draws} draw calls, ${g.triangles} triangles`);
  await turn(Math.PI / 2 / 0.0023, 0); await sleep(200); await shot(p, '5-look-right');
  await turn(Math.PI / 2 / 0.0023, 0); await sleep(200); await shot(p, '6-look-back');
  await p.context().close();
}

async function onPhone(): Promise<void> {
  const f = await enter(true);
  await sleep(400);
  const cdp = await f.context().newCDPSession(f);
  const touch = (type: string, points: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points });
  const before = await dbg(f);
  await touch('touchStart', [{ x: 480, y: 160, id: 1 }]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: 480 + i * 10, y: 160, id: 1 }]);
  await touch('touchEnd', []);
  check((await dbg(f)).look.yaw > before.look.yaw + 0.3, 'phone: dragging a finger turns the view');
  const pad = (await f.locator('.pad-fire').boundingBox())!;
  const [x, y] = [pad.x + pad.width / 2, pad.y + pad.height / 2];
  const pre = await dbg(f);
  await touch('touchStart', [{ x, y, id: 1 }]);
  for (let i = 1; i <= 8; i++) { await touch('touchMove', [{ x: x - i * 8, y, id: 1 }]); await sleep(50); }
  await shot(f, 'phone-1-fire');
  await touch('touchEnd', []); await sleep(200);
  const post = await dbg(f);
  check(post.look.yaw < pre.look.yaw - 0.2 && post.mag < pre.mag, `phone: the fire button fires and aims at the same time (${pre.mag - post.mag} rounds, turned ${(post.look.yaw - pre.look.yaw).toFixed(2)})`);
  const stick = (await f.locator('.stick').boundingBox())!;
  const s = { x: stick.x + 64, y: stick.y + 64 };
  await touch('touchStart', [{ ...s, id: 1 }]); await touch('touchMove', [{ x: s.x, y: s.y - 90, id: 1 }]); await sleep(300);
  check((await dbg(f)).sprint, 'phone: pushing the stick all the way sprints');
  await touch('touchEnd', []); await sleep(300);
  const at = await dbg(f);
  await touch('touchStart', [{ x: 250, y: 260, id: 1 }]); await sleep(150);
  check(Math.abs((await f.locator('.stick').boundingBox())!.x + 64 - 250) < 2, 'phone: the move stick appears under the thumb');
  await touch('touchMove', [{ x: 250, y: 300, id: 1 }]); await sleep(700);
  const back = await dbg(f);
  check(Math.cos(back.players[0].facing - at.look.yaw) < -0.8, `phone: walking backwards, the character faces the camera (${back.players[0].facing.toFixed(2)})`);
  await shot(f, 'phone-3-facing');
  await touch('touchEnd', []); await sleep(200);
  const look = (await f.locator('.look').boundingBox())!;
  const l = { x: look.x + look.width / 2, y: look.y + look.height / 2 };
  const seen = (await dbg(f)).look.yaw;
  await touch('touchStart', [{ x: 100, y: 300, id: 1 }, { ...l, id: 2 }]);
  await touch('touchMove', [{ x: 100, y: 255, id: 1 }, { x: l.x + 40, y: l.y, id: 2 }]); await sleep(500);
  const both = await dbg(f);
  await shot(f, 'phone-4-two-sticks');
  await touch('touchEnd', []); await sleep(200);
  check(both.look.yaw > seen + 0.5 && Math.hypot(both.me.x - back.me.x, both.me.z - back.me.z) > 0.5, 'phone: both sticks work at once, one moves and the other turns the view');
  const tap = async (sel: string) => { const b = (await f.locator(sel).boundingBox())!; await touch('touchStart', [{ x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }]); await sleep(80); await touch('touchEnd', []); };
  await tap('.pad-prone');
  const down = await lying(f, true);
  await sleep(600); await shot(f, 'phone-2-prone');
  await tap('.pad-prone');
  check(down && await lying(f, false), 'phone: the prone button lies down and gets up');
}

async function together(): Promise<void> {
  const on = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);
  const [host, guest] = [await open(false), await open(false)];
  await host.goto(URL_);
  await startMatch(host, 'online', { mode: 'shoulder' });
  const code = await host.getByTestId('invite-code').innerText();
  await guest.goto(`${URL_}/join`);
  await guest.locator('[data-testid="code-input"] input').fill(code);
  await on(guest, 'join').click();
  await on(guest, 'lobby-mode').waitFor();
  await on(guest, 'ready').click(); await on(host, 'ready').click();
  await host.waitForFunction(() => document.querySelectorAll('[data-ready="true"]').length === 2);
  await on(host, 'start').click();
  await Promise.all([playing(host), playing(guest)]);
  await guest.keyboard.down('KeyW'); await guest.waitForFunction(() => (window as any).sgmo().me.x > 8, null, { timeout: 6000 }).catch(() => undefined); await guest.keyboard.up('KeyW'); await sleep(400);
  const [h, g] = await Promise.all([dbg(host), dbg(guest)]);
  check(h.mode === 'shoulder' && g.mode === 'shoulder', 'two players: the guest gets the mode the host chose');
  const mate = h.players.find((q: any) => q.slot === 1);
  check(mate.x > h.me.x + 4 && Math.abs(mate.x - g.me.x) < 0.5, `two players: each moves alone and both agree on where (host sees ${mate.x.toFixed(1)}, guest ${g.me.x.toFixed(1)}, host at ${h.me.x.toFixed(1)})`);
  await shot(host, 'coop-host');
}

try {
  await Promise.all([desktop(), onPhone()]);
  await together();
} catch (e) {
  check(false, `crashed: ${(e as Error).message.split('\n').slice(0, 3).join(' ')}`);
  for (const c of browser.contexts()) for (const p of c.pages()) await shot(p, 'crash').catch(() => undefined);
} finally {
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
  await browser.close();
  server?.kill();
}
