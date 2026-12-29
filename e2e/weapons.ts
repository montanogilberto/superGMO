/**
 * Chooses a weapon in a real Chrome window, in the menu and in the lobby, and plays with it.
 *   npx tsx e2e/weapons.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { confirmMatch, prepareMatch, startMatch } from './menu.ts';

const PORT = Number(process.env.E2E_PORT ?? 28030);
const URL_ = `http://localhost:${PORT}`;
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), STORY: 'off' } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const shot = (p: Page, name: string) => p.screenshot({ path: `${OUT}/weapons-${name}.png` });
const visible = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);
async function open(o: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...o });
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (/heavy rifle model/.test(m.text()) || (m.type() === 'error' && !/Failed to load/.test(m.text()))) errors.push(m.text()); });
  return p;
}
const playing = (p: Page) => p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });
const phone: BrowserContextOptions = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function solo(mode: 'side' | 'shoulder', character: 'gael' | 'gilbertito'): Promise<void> {
  const p = await open(mode === 'side' ? { deviceScaleFactor: 3 } : {});
  await p.goto(URL_);
  await prepareMatch(p, 'solo', { character, weapon: 'heavy', mode });
  await shot(p, `${mode}-0-menu`);
  await p.reload();
  await visible(p, 'menu-solo').click();
  await visible(p, 'wizard-next').click();
  check(await visible(p, 'weapon-heavy').locator('input').isChecked(), `${mode}: the choice is remembered after reloading`);
  await visible(p, 'wizard-next').click();
  await visible(p, 'wizard-back').click();
  check(await visible(p, 'weapon-heavy').locator('input').isChecked(), `${mode}: going back a step keeps the choice`);
  await visible(p, 'wizard-next').click();
  await visible(p, 'level-jungle').click();
  await visible(p, `mode-${mode}`).click();
  await confirmMatch(p, 'solo');
  await playing(p); await sleep(700);
  check(await p.getByTestId('hud-0').getAttribute('data-weapon') === 'heavy', `${mode}: the match starts with the heavy rifle`);
  await shot(p, `${mode}-1-stand`);
  if (mode === 'shoulder') { await p.mouse.click(640, 360); await p.mouse.move(900, 380); await sleep(600); await shot(p, `${mode}-2-turned`); await p.mouse.move(640, 360); }
  await p.keyboard.down('KeyD'); await sleep(500); await shot(p, `${mode}-3-run`); await p.keyboard.up('KeyD');
  await p.keyboard.press('KeyZ', { delay: 60 }); await sleep(1000); await shot(p, `${mode}-4-prone`);
  if (mode === 'shoulder') { await p.mouse.down(); await sleep(900); await p.mouse.up(); check(/^(1[0-5]) \//.test((await p.getByTestId('hud-0').locator('.card-bottom').innerText()).replace(/^\D+/, '')), 'shoulder: firing empties its 16-round magazine'); }
  await p.context().close();
}

async function together(): Promise<void> {
  const p1 = await open();
  await p1.goto(URL_);
  await startMatch(p1, 'online');
  const code = await visible(p1, 'invite-code').innerText();
  const p2 = await open(phone);
  await p2.goto(URL_); await shot(p2, 'coop-0-menu-phone');
  await visible(p2, 'menu-code').click();
  await visible(p2, 'code-input').locator('input').fill(code);
  await p2.locator('.join-form [data-testid="weapon-heavy"]').click(); // the menu may still be leaving
  await shot(p2, 'coop-1-join-phone');
  await visible(p2, 'join').click();
  for (const p of [p1, p2]) await visible(p, 'loadout-1').getByText('Rifle pesado').waitFor({ timeout: 8000 });
  await visible(p1, 'weapon-change').click();
  for (const p of [p1, p2]) await visible(p, 'loadout-0').getByText('Rifle pesado').waitFor({ timeout: 4000 });
  check(true, 'both screens show the weapon chosen by each player, also after changing it in the lobby');
  await shot(p1, 'coop-2-lobby'); await shot(p2, 'coop-2-lobby-phone');
  await visible(p1, 'weapon-change').click();
  await visible(p2, 'loadout-0').getByText('Rifle pesado').waitFor({ state: 'detached', timeout: 4000 });
  await visible(p1, 'ready').click(); await visible(p2, 'ready').click();
  await p1.waitForFunction(() => document.querySelectorAll('[data-ready="true"]').length === 2);
  await visible(p1, 'start').click();
  await Promise.all([playing(p1), playing(p2)]); await sleep(700);
  check(await p1.getByTestId('hud-0').getAttribute('data-weapon') === 'rifle' && await p1.getByTestId('hud-1').getAttribute('data-weapon') === 'heavy', 'each player carries their own');
  await shot(p1, 'coop-3-match');
}

const results = await Promise.allSettled([solo('side', 'gael'), solo('shoulder', 'gilbertito'), together()]);
for (const r of results) if (r.status === 'rejected') check(false, `crashed: ${String((r.reason as Error).message).slice(0, 300)}`);
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(' | ')}` : ''}`);
await browser.close();
server.kill();
