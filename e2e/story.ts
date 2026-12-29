/**
 * Goes through the story in a real Chrome: opening, votes to skip, radio, boss and world 10, and photographs it.
 *   npx tsx e2e/story.ts [together|boss]      Requires `npm run build`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { campaignToken, TEST_SECRET } from './campaign.ts';
import { startMatch } from './menu.ts';

const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.E2E_PORT ?? 28201);
const url = (port: number) => `http://localhost:${port}`;
/** One server where levels start at the beginning, another where they start at the boss. */
const servers = [[PORT, '0'], [PORT + 1, '99']].map(([port, zone]) => spawn('node', ['server/dist/index.js'], {
  stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(port), DEBUG_START_ZONE: String(zone), PROGRESS_SECRET: TEST_SECRET, CREATE_LIMIT_PER_MINUTE: '100', MAX_ROOMS_PER_IP: '100' },
}));
process.on('exit', () => { for (const s of servers) s.kill(); });
await Promise.all(servers.map((s) => new Promise<void>((r) => s.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }))));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
const check = (ok: boolean, what: string) => { if (!ok) failed = true; console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); };
const visible = (p: Page, id: string) => p.locator(`[data-testid="${id}"]:visible`).first();
const scene = (p: Page, id: string) => p.locator(`[data-testid="cutscene"][data-scene="${id}"]`).waitFor({ timeout: 25_000 });
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/story-${name}.png` });
const errors: string[] = [];

async function open(size: { width: number; height: number }, token?: string, touch = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: size, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript((t) => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); if (t) localStorage.setItem('sgmo.progress', t); }, token);
  // The story's audio player is not in the page, so its sounds are noted as they start.
  await ctx.addInitScript(() => {
    const said: string[] = []; Object.assign(window, { said });
    const { play } = HTMLAudioElement.prototype;
    HTMLAudioElement.prototype.play = function (this: HTMLAudioElement) { const file = this.src.split('/').at(-1)!; return play.call(this).then(() => { if (!this.muted && this.volume > 0) said.push(file); }); };
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  return p;
}
async function enter(p: Page, port: number, world: string, level: number): Promise<void> {
  await p.goto(`${url(port)}/worlds`);
  await p.getByTestId(`world-${world}`).click();
  await p.getByTestId(`level-${level}`).click();
  await p.getByTestId('world-play').click();
}

async function together(): Promise<void> {
  const [a, b] = [await open({ width: 1280, height: 720 }), await open({ width: 812, height: 375 }, undefined, true)];
  await a.goto(url(PORT)); await startMatch(a, 'online');
  const code = (await visible(a, 'invite-code').textContent({ timeout: 20_000 }))!.replace(/\W/g, '');
  await b.goto(`${url(PORT)}/join`); await b.waitForTimeout(800); /* the page clears the field as it enters */ await visible(b, 'code-input').locator('input').fill(code); await visible(b, 'join').click();
  for (const p of [a, b]) await visible(p, 'ready').click();
  await visible(a, 'start').click();
  await Promise.all([scene(a, 'prologue'), scene(b, 'prologue')]);
  await Promise.all([a, b].map((p) => p.waitForFunction(() => (window as any).said.length > 0, null, { timeout: 5000 }).catch(() => undefined)));
  const spoken = await Promise.all([a, b].map((p) => p.evaluate(() => (window as any).said as string[])));
  check(spoken.every((s) => s.some((f) => f.startsWith('prologue-1'))), `both hear the narrator: ${spoken.join(' | ')}`);
  await shot(a, 'prologue'); await shot(b, 'prologue-phone');
  await visible(a, 'skip').click();
  await b.waitForFunction(() => document.querySelector('[data-testid="skip-votes"]')?.textContent?.includes('1/2'));
  await shot(a, 'waiting');
  check(await b.locator('[data-scene="prologue"]').count() === 1, 'one vote does not skip the scene');
  await visible(b, 'skip').click();
  await Promise.all([scene(a, 'team'), scene(b, 'team')]);
  check(true, 'two votes skip it on both screens');
  await a.waitForTimeout(400); await shot(a, 'team');
  for (const p of [a, b]) await visible(p, 'skip').click();
  await scene(a, 'jungle-intro'); await a.waitForTimeout(900);
  const caption = await a.locator('.cutscene .speech').innerText();
  check(caption.includes('Perdimos contacto'), `the caption is on screen: ${caption.replace(/\n/g, ' ')}`);
  await shot(a, 'jungle-intro');
  for (const p of [a, b]) await visible(p, 'skip').click();
  for (const p of [a, b]) await p.locator('[data-testid="radio"] .speech').waitFor({ timeout: 8000 });
  check(true, 'the cousins talk on the radio when the level starts');
  await a.waitForTimeout(500); await shot(a, 'radio'); await shot(b, 'radio-phone');
}

async function boss(): Promise<void> {
  const p = await open({ width: 1280, height: 720 }, campaignToken('all'));
  await enter(p, PORT + 1, 'space', 5);
  await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 90_000 })
    .catch(async (e: unknown) => { await shot(p, 'space-stuck'); console.log(await p.evaluate(() => JSON.stringify((window as any).sgmo?.() ?? null)?.slice(0, 300))); throw e; });
  // Jumps and changes lanes, so no crate holds the player back.
  await p.keyboard.down('KeyD');
  for (let i = 0; i < 60 && await p.locator('[data-scene="space-boss"]').count() === 0; i++) await Promise.all([p.keyboard.press('Space', { delay: 60 }), p.keyboard.press(Math.floor(i / 3) % 2 ? 'KeyW' : 'KeyS', { delay: 260 })]);
  await p.keyboard.up('KeyD');
  await scene(p, 'space-boss');
  await p.waitForTimeout(500); await shot(p, 'space-boss');
  await visible(p, 'skip').click();
  await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing');
  check(true, 'the last boss is presented, then the fight begins');
}
const only = process.argv[2];
await Promise.all([...(only === 'boss' ? [] : [together()]), ...(only === 'together' ? [] : [boss()])].map((run) => run.catch((e: unknown) => check(false, (e as Error).message.split('\n').slice(0, 3).join(' ')))));
check(errors.length === 0, `no errors on the page ${errors.slice(0, 2).join(' | ')}`);
await browser.close();
for (const s of servers) s.kill();
process.exitCode = failed ? 1 : 0;
