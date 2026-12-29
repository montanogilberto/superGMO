/**
 * Drives the built game in real Chrome windows against a real server.
 *   npx tsx e2e/run.ts <scenario>    scenarios: play | network | boss | invites | campaign
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { campaignToken, TEST_SECRET } from './campaign.ts';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core';
import { startMatch } from './menu.ts';

const scenario = process.argv[2] ?? 'play';
const PORT = Number(process.env.E2E_PORT ?? 28000) + ['play', 'network', 'boss', 'invites', 'campaign'].indexOf(scenario);
/** Set E2E_URL to test a published game instead of starting a local server (play and network only). */
const REMOTE = process.env.E2E_URL?.replace(/\/$/, '');
const URL_ = REMOTE ?? `http://localhost:${PORT}`;
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });

const checks: string[] = [];
function check(ok: boolean, what: string) { checks.push(`${ok ? 'PASS' : 'FAIL'}  ${what}`); console.log(checks.at(-1)); if (!ok) process.exitCode = 1; }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const server = REMOTE ? null : spawn('node', ['server/dist/index.js'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, STORY: 'off', PORT: String(PORT), PROGRESS_SECRET: TEST_SECRET, ...(scenario === 'boss' || scenario === 'campaign' ? { DEBUG_START_ZONE: '99' } : {}), ...(scenario === 'invites' ? { INVITE_TTL_SECONDS: '12' } : {}),
    ...(scenario === 'play' ? { SIMULATE_LATENCY_MS: '80' } : {}) },
});
if (server) await new Promise<void>((r) => server.stdout!.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));

const browser: Browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', ...(process.env.E2E_CHROME_ARGS?.split('|') ?? [])] });
const errors: string[] = [];
/** Campaign the host starts with. */
const hostProgress = scenario === 'boss' ? campaignToken({ world: 'jungle', level: 5 }) : scenario === 'campaign' ? campaignToken({ world: 'beach', level: 5 }) : null;
async function open(name: string, o: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...o });
  // This one checks rules, not looks (e2e/worlds.ts does).
  if (scenario === 'campaign') await ctx.addInitScript(() => localStorage.setItem('sgmo.settings', JSON.stringify({ quality: 'low' })));
  if (name === 'P1' && hostProgress) await ctx.addInitScript((t) => { if (!localStorage.getItem('sgmo.progress')) localStorage.setItem('sgmo.progress', t); }, hostProgress);
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET|WebSocket|Failed to load/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  return page;
}
const phone: BrowserContextOptions = { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/${scenario}-${name}.png` });
const id = (p: Page, t: string) => p.getByTestId(t);
const visible = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);

/** Reads the QR exactly like a phone camera would: from the pixels on screen. */
async function scan(p: Page): Promise<string> {
  await id(p, 'qr').waitFor();
  await sleep(300);
  const png = PNG.sync.read(await id(p, 'qr').screenshot());
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)!.data;
}
async function lobby(guestOptions: BrowserContextOptions = phone) {
  const p1 = await open('P1');
  await p1.goto(URL_);
  await startMatch(p1, 'online');
  const url = await scan(p1);
  const p2 = await open('P2', guestOptions);
  await p2.goto(url);
  return { p1, p2, url };
}
async function start(p1: Page, p2: Page) {
  await id(p2, 'join').click();
  await visible(p2, 'ready').waitFor();
  await visible(p1, 'ready').click();
  await visible(p2, 'ready').click();
  await p1.waitForFunction(() => document.querySelectorAll('[data-ready="true"]').length === 2);
}
const inGame = async (...ps: Page[]) => { for (const p of ps) await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 45_000 }); };

try {
  if (scenario === 'play') {
    const { p1, p2, url } = await lobby();
    check(new RegExp(`^${URL_}/join/[\\w-]{43}$`).test(url), 'QR on screen decodes to the invitation link');
    await shot(p1, '1-host-waiting');
    const inView = async () => { const b = (await visible(p1, 'start').boundingBox())!; return b.y + b.height <= p1.viewportSize()!.height; };
    check(await inView(), 'desktop host sees QR, ready and start without scrolling');
    await p1.setViewportSize({ width: 844, height: 390 }); await sleep(400); await shot(p1, '1b-host-landscape-phone');
    check(await inView(), 'phone host (landscape) sees ready and start without scrolling');
    await p1.setViewportSize({ width: 390, height: 844 }); await sleep(400); await shot(p1, '1c-host-portrait');
    await p1.setViewportSize({ width: 1280, height: 720 });
    await shot(p2, '2-guest-invited');
    await start(p1, p2);
    await shot(p1, '3-lobby-ready');
    await shot(p2, '3b-lobby-phone');
    const wears = async (p: Page, slot: number, name: string) => { await visible(p, `seat-${slot}`).getByText(name).waitFor({ timeout: 4000 }); };
    for (const p of [p1, p2]) { await wears(p, 0, 'Gael Soldier'); await wears(p, 1, 'Gilbertito Soldier'); }
    check(true, 'both screens show who plays Gael and who plays Gilbertito');
    await visible(p2, 'ready').click();
    await visible(p2, 'character-change').click();
    for (const p of [p1, p2]) await wears(p, 1, 'Gael Soldier');
    await visible(p2, 'character-change').click();
    for (const p of [p1, p2]) await wears(p, 1, 'Gilbertito Soldier');
    await visible(p2, 'ready').click();
    await p1.waitForFunction(() => document.querySelectorAll('[data-ready="true"]').length === 2);
    check(true, 'a character changed in the lobby shows on both screens');
    await visible(p1, 'start').click();
    await inGame(p1, p2);
    check(true, 'both browsers enter the 3D level');
    // Both act at the same time: P1 with the keyboard, P2 with the touch stick and fire button.
    const a0 = await dbg(p1);
    await p1.keyboard.down('KeyD'); await p1.keyboard.down('KeyJ');
    const stick = (await p2.locator('.stick').boundingBox())!;
    const fire = (await p2.locator('.pad-fire').boundingBox())!;
    const cdp = await p2.context().newCDPSession(p2);
    const pts = (dx: number) => [{ x: stick.x + 64 + dx, y: stick.y + 64, id: 1 }, { x: fire.x + 30, y: fire.y + 30, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(0) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(50) });
    await sleep(700);
    const mid = await dbg(p1);
    check(mid.me.x > a0.me.x + 2 && mid.players.every((p: any, i: number) => p.x > a0.players[i].x + 2), 'keyboard and touch players move at the same time');
    const flight: number[] = [];
    for (let i = 0; i < 25; i++) { flight.push((await dbg(p1)).me.pending); await sleep(55); }
    const median = flight.sort((a, b) => a - b)[12]!;
    check(median >= 1 && median <= 10, `prediction runs ahead of the server with simulated latency (median ${median}, max ${flight.at(-1)} inputs in flight)`);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(0) });
    await p1.keyboard.up('KeyD');
    await sleep(2500);
    await shot(p1, '4-fight-desktop'); await shot(p2, '4-fight-phone');
    // Compare the same server tick, and only while there are enemies: the players may have just killed them all.
    const ids = (d: any) => d.enemies.map((e: any) => e.key).sort().join();
    let [d1, d2] = await Promise.all([dbg(p1), dbg(p2)]);
    const comparable = () => d1.tick === d2.tick && d1.enemies.length + d2.enemies.length > 0;
    for (const end = Date.now() + 15_000; !comparable() && Date.now() < end;) {
      if (d1.enemies.length + d2.enemies.length === 0) await Promise.all([p1, p2].map(async (p) => { // walk on to the next ones, over the log in the way
        await p.keyboard.down('KeyD'); await p.keyboard.press('Space', { delay: 80 }); await sleep(500); await p.keyboard.up('KeyD');
      }));
      else await sleep(40);
      [d1, d2] = await Promise.all([dbg(p1), dbg(p2)]);
    }
    check(comparable() && ids(d1) === ids(d2), `both see the same enemies (${ids(d1)} / ${ids(d2)}, ticks ${d1.tick} / ${d2.tick})`);
    check(d1.players.every((p: any) => Math.abs(p.screen.x) < 1 && Math.abs(p.screen.y) < 1), 'the camera keeps both players in frame');
    await p1.keyboard.down('KeyD');
    for (let i = 0; i < 8; i++) { await sleep(700); if (i % 3 === 0) await p1.keyboard.press('Space', { delay: 80 }); }
    await p1.keyboard.up('KeyD');
    await sleep(600);
    const [e1, e2] = await Promise.all([dbg(p1), dbg(p2)]);
    check(e1.score > 0 && Math.abs(e1.score - e2.score) <= 300, `shared score advances (${e1.score} / ${e2.score})`);
    const self = e1.players[0];
    check(Math.hypot(e1.me.x - self.x, e1.me.z - self.z) < 0.6, 'prediction agrees with the server once input stops');
    check(e1.players.every((p: any) => Math.abs(p.screen.x) < 1), 'players far apart still share the frame');
    await shot(p1, '5-apart');
    const fps = await p1.evaluate<number>(`new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 1500) r(n / 1.5); else requestAnimationFrame(f); }; requestAnimationFrame(f); })`);
    console.log(`info  ${fps.toFixed(0)} fps, ${e1.draws} draw calls, ${e1.triangles} triangles`);
    await p2.setViewportSize({ width: 390, height: 844 }); await sleep(1500); await shot(p2, '6-portrait');
    check((await dbg(p2)).players.every((p: any) => Math.abs(p.screen.x) < 1), 'an upright phone also frames both players');
  }

  if (scenario === 'network') {
    const { p1, p2 } = await lobby({});
    await start(p1, p2);
    await visible(p1, 'start').click();
    await inGame(p1, p2);
    await p2.keyboard.down('KeyD'); await sleep(900); await p2.keyboard.up('KeyD'); await sleep(300);
    const before = (await dbg(p1)).players[1];
    const t0 = Date.now();
    await p2.context().setOffline(true);
    await id(p1, 'notice-suspended').waitFor({ timeout: 15000 });
    check(true, `teammate sees the pause ${((Date.now() - t0) / 1000).toFixed(1)} s after the network goes down`);
    check(await p1.locator('[data-testid="hud-1"] [data-connection="RECONNECTING"]').count() === 1, 'HUD shows RECONNECTING for the lost player');
    await id(p2, 'notice-reconnecting').waitFor({ timeout: 15000 });
    await shot(p1, '1-suspended'); await shot(p2, '2-offline');
    await p2.context().setOffline(false);
    await inGame(p1, p2);
    const after = (await dbg(p1)).players[1];
    check(after.key === before.key && Math.abs(after.x - before.x) < 0.5 && after.hp === before.hp, 'after the cut, same seat, position and health');
    const seqMoves = async (p: Page, slot: number) => { const x = (await dbg(p1)).players[slot].x; await p.keyboard.down('KeyD'); await sleep(600); await p.keyboard.up('KeyD'); await sleep(200); return (await dbg(p1)).players[slot].x - x; };
    check(await seqMoves(p2, 1) > 2, 'the reconnected player can move again');
    await p2.reload();
    await inGame(p1, p2);
    check((await dbg(p1)).players[1].key === before.key, 'a page reload returns to the same seat');
    check(await seqMoves(p2, 1) > 2, 'and can move after the reload');
    await p1.reload();
    await inGame(p1, p2);
    check(await seqMoves(p1, 0) > 2, 'the host can reload too');
    await p2.close();
    await id(p1, 'notice-suspended').waitFor();
    check(true, 'closing the tab pauses the match for the reconnection window');
  }

  if (scenario === 'boss') {
    const { p1, p2 } = await lobby({});
    await start(p1, p2);
    await visible(p1, 'start').click();
    await inGame(p1, p2);
    for (const p of [p1, p2]) { await p.keyboard.down('KeyJ'); await p.keyboard.down('KeyD'); }
    await id(p1, 'boss').waitFor({ timeout: 15000 });
    await sleep(900);
    for (const p of [p1, p2]) await p.keyboard.up('KeyD');
    check(await id(p2, 'boss').count() === 1, 'both see the shared boss bar');
    let shots = 0;
    const end = Date.now() + 110_000;
    let framed = 0; let inFrame = 0; let same = 0; let compared = 0;
    while (Date.now() < end) {
      const [a, b] = await Promise.all([dbg(p1), dbg(p2)]);
      if (a?.phase !== 'playing' || b?.phase !== 'playing') break;
      if (a.enemies.length === 0 && a.zone >= 4) { // the boss fell: on to the flag
        for (const [i, p] of [p1, p2].entries()) if (a.players[i]?.flag === 0) { await p.keyboard.up('KeyJ'); void p.keyboard.press('KeyD', { delay: 240 }).catch(() => undefined); void p.keyboard.press('Space', { delay: 60 }).catch(() => undefined); }
        await sleep(260);
        continue;
      }
      const [ba, bb] = [a, b].map((d) => d.enemies.find((e: any) => e.kind === 'boss'));
      if (ba && a.players.every((p: any) => Math.abs(ba.x - p.x) < 24)) { framed++; if (a.bossScreen && Math.abs(a.bossScreen.x) < 0.95) inFrame++; }
      if (ba && bb) { compared++; if (Math.abs(ba.hp - bb.hp) < 150 && Math.abs(ba.x - bb.x) < 0.5) same++; }
      if (ba && shots < 4 && (ba.anim === 'windup' || ba.anim === 'attack')) await shot(p1, `boss-${++shots}`);
      for (const [i, p] of [p1, p2].entries()) {
        const me = a.players[i];
        if (!me || !ba) continue;
        const far = ba.x - me.x;
        const k = far > 14 ? 'KeyD' : far < 9 ? 'KeyA' : Math.random() < 0.5 ? 'KeyW' : 'KeyS';
        void p.keyboard.press(k, { delay: 220 }).catch(() => undefined);
        if (Math.random() < 0.45) void p.keyboard.press('Space', { delay: 60 }).catch(() => undefined);
      }
      await sleep(260);
    }
    check(framed > 10 && inFrame / framed > 0.9, `the boss stays in frame (${inFrame}/${framed} samples)`);
    check(compared > 10 && same / compared > 0.95, `boss health and position match in both browsers (${same}/${compared} samples)`);
    const [a, b] = await Promise.all([dbg(p1), dbg(p2)]);
    check(a.phase === 'victory' && b.phase === 'victory', `both beat the boss and take the flag together (${a.phase}/${b.phase}, zone ${a.zone}, flags ${a.players.map((p: any) => p.flag)})`);
    await sleep(500);
    await shot(p1, '5-result');
    if (a.phase === 'victory' || a.phase === 'gameover') {
      await visible(p2, 'again').click();
      await visible(p1, 'ready').waitFor();
      check(true, 'both return to the same lobby for a rematch');
    }
  }

  // Two players with different campaigns: choose a level together, win it, get a reward each and go on to the next world.
  if (scenario === 'campaign') {
    const { p1, p2 } = await lobby({});
    await id(p2, 'join').click();
    await visible(p2, 'mission').waitFor();
    const mission = (p: Page) => visible(p, 'mission').getAttribute('data-mission');
    check(await mission(p1) === 'beach-5' && await mission(p2) === 'beach-5', 'the room starts at the host\'s frontier, on both screens');
    check(await visible(p2, 'change-mission').count() === 0, 'only the host can change the mission');
    await visible(p2, 'ready').click();
    await p1.waitForFunction(() => document.querySelectorAll('[data-ready="true"]').length === 1);
    await visible(p1, 'change-mission').click();
    await visible(p1, 'world-city').click();
    await visible(p1, 'world-locked').waitFor();
    check(await visible(p1, 'world-play').count() === 0, 'a locked world cannot be chosen');
    await visible(p1, 'world-jungle').click();
    await visible(p1, 'level-5').click();
    await visible(p1, 'world-play').click();
    await p2.waitForFunction(() => document.querySelector('[data-mission="jungle-5"]'));
    check(await p1.locator('[data-ready="true"]').count() === 0, 'changing the mission asks both players again');
    await visible(p1, 'change-mission').click(); await visible(p1, 'world-beach').click(); await visible(p1, 'level-5').click(); await visible(p1, 'world-play').click();
    await p2.waitForFunction(() => document.querySelector('[data-mission="beach-5"]'));
    await shot(p2, '1-guest-lobby');
    await visible(p1, 'ready').click(); await visible(p2, 'ready').click();
    await p1.waitForFunction(() => document.querySelectorAll('[data-ready="true"]').length === 2);
    await visible(p1, 'start').click();
    await inGame(p1, p2);
    const [a, b] = await Promise.all([dbg(p1), dbg(p2)]);
    check(a.level === 'beach-5' && b.level === 'beach-5', 'both load the same world and level');
    // The fight itself is covered by the boss scenario: here the bots only need to win.
    for (const p of [p1, p2]) await p.keyboard.down('KeyJ');
    for (const end = Date.now() + 100_000; Date.now() < end;) {
      const d = await dbg(p1);
      if (d?.phase !== 'playing') break;
      const boss = d.enemies.find((e: any) => e.kind === 'dreadcrab') ?? { x: 999 };
      for (const [i, p] of [p1, p2].entries()) {
        const far = boss.x - (d.players[i]?.x ?? 0);
        void p.keyboard.press(far > 14 ? 'KeyD' : far < 9 ? 'KeyA' : Math.random() < 0.5 ? 'KeyW' : 'KeyS', { delay: 220 }).catch(() => undefined);
        if (Math.random() < 0.45) void p.keyboard.press('Space', { delay: 60 }).catch(() => undefined);
      }
      await sleep(260);
    }
    for (const p of [p1, p2]) await p.keyboard.up('KeyJ');
    await Promise.all([p1, p2].map((p) => id(p, 'reward').waitFor({ timeout: 10_000 })));
    await sleep(400); await shot(p1, '2-result-host'); await shot(p2, '3-result-guest');
    check(await id(p1, 'reward').locator('.world-reward').count() === 1, 'the host completes the world and gets its reward');
    check(await id(p2, 'reward').locator('.world-reward').count() === 0, 'the guest, far behind, gets experience but not the world');
    check(await id(p2, 'next-level').count() === 0, 'only the host can continue');
    await id(p1, 'next-level').click();
    await p1.waitForFunction(() => (window as any).sgmo?.()?.level === 'city-1', null, { timeout: 45_000 });
    await inGame(p1, p2);
    check((await dbg(p2)).level === 'city-1', 'both go on to the next world together');
    await shot(p2, '4-next-world');
  }

  if (scenario === 'invites') {
    const { p1, p2, url } = await lobby();
    await id(p1, 'invite-closed').waitFor({ timeout: 20000 });
    await shot(p1, '1-expired');
    await id(p2, 'join').click();
    await p2.locator('ion-toast').first().waitFor();
    await sleep(1300);
    await shot(p2, '2-expired-guest');
    check((await p2.evaluate(() => String((document.querySelector('ion-toast') as any)?.message))).includes('venció'), 'an expired QR is refused with a clear message');
    await id(p1, 'invite-new').click();
    const url2 = await scan(p1);
    check(url2 !== url, 'the host can create a new invitation');
    const code = await id(p1, 'invite-code').innerText();
    await p2.goto(`${URL_}/join`);
    await p2.locator('[data-testid="code-input"] input').fill(code.toLowerCase());
    await shot(p2, '3-code');
    await visible(p2, 'join').click();
    await visible(p2, 'ready').waitFor();
    check(true, 'a typed code joins the room');
    const p3 = await open('P3');
    await p3.goto(url2);
    await id(p3, 'join').click();
    await p3.locator('ion-toast').first().waitFor();
    check(p3.url().includes('/join/'), 'a third player with the same QR is refused');
    await visible(p1, 'cancel').click();
    await p1.locator('ion-toast').first().waitFor(); await sleep(1300);
    await shot(p1, '4-confirm-cancel');
    await p1.evaluate(() => { const b = [...document.querySelectorAll('ion-toast')].at(-1)!.shadowRoot!.querySelectorAll<HTMLElement>('.toast-button'); b[b.length - 1]!.click(); });
    await visible(p2, 'menu-online').waitFor();
    check(true, 'cancelling the session returns the guest to the menu');
    await p1.goto(`${URL_}/options`); await sleep(500); await shot(p1, '5-options');
    await p1.goto(`${URL_}/how-to-play`); await sleep(500); await shot(p1, '6-how');
    await p1.goto(URL_); await sleep(500); await shot(p1, '7-menu');
    await startMatch(p1, 'solo', { character: 'gilbertito' }); await inGame(p1);
    check((await dbg(p1)).players[0].character === 'gilbertito', 'single player starts with the character picked in the menu');
    await sleep(700); await shot(p1, '7c-solo-gilbertito');
    // Back at the menu with a match to recover, on a slow network: nothing else can be started.
    await p1.route('**/matchmake/reconnect/**', async (r) => { await sleep(1500); await r.continue(); });
    await p1.goto(URL_);
    await p1.locator('.menu .center-loader').waitFor();
    check(await id(p1, 'menu-solo').count() === 0, 'the menu shows a loader and no buttons while recovering a match');
    await shot(p1, '8-recovering');
    await inGame(p1);
    check(true, 'and the match is recovered');
  }
} catch (e) {
  check(false, `scenario crashed: ${(e as Error).message.split('\n').slice(0, 3).join(' ')}`);
  let i = 0;
  for (const c of browser.contexts()) for (const p of c.pages()) await shot(p, `crash-${++i}`).catch(() => undefined);
} finally {
  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
  await browser.close();
  server?.kill();
}
