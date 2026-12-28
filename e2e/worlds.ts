/**
 * Opens every world in a real Chrome and photographs it.
 *   npx tsx e2e/worlds.ts [previews] [world...]
 * `previews` also replaces the pictures of the world menu (client/src/assets/worlds). Requires `npm run build`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { WORLDS, type Mission } from '@sgmo/shared';
import { chromium, type Page } from 'playwright-core';
import { campaignToken, TEST_SECRET } from './campaign.ts';

const args = process.argv.slice(2);
const previews = args.includes('previews');
const chosen = WORLDS.filter((w) => args.every((a) => a === 'previews') || args.includes(w.id));
const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
mkdirSync('client/src/assets/worlds', { recursive: true });
/** Two runs at once need different ports. */
const PORT = Number(process.env.E2E_PORT ?? 28101);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One server where levels start at the beginning, another where they start at the last zone: the boss. */
const servers = [[String(PORT), '0'], [String(PORT + 1), '99']].map(([port, DEBUG_START_ZONE]) => spawn('node', ['server/dist/index.js'], {
  stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, STORY: 'off', PORT: port, DEBUG_START_ZONE, PROGRESS_SECRET: TEST_SECRET, CREATE_LIMIT_PER_MINUTE: '100', MAX_ROOMS_PER_IP: '100' },
}));
process.on('exit', () => { for (const s of servers) s.kill(); });
await Promise.all(servers.map((s) => new Promise<void>((r) => s.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }))));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const token = campaignToken('all');
let failed = false;

async function enter(port: number, { world, level }: Mission): Promise<{ page: Page; errors: string[] }> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((t) => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.progress', t); }, token);
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /THREE/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${port}/worlds`);
  await page.getByTestId(`world-${world}`).click();
  await page.getByTestId(`level-${level}`).click();
  await page.getByTestId('world-play').click();
  await page.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 120_000 });
  return { page, errors };
}

/** Runs to the right, jumping and changing lanes so nothing holds the player back, until `done`. */
async function advance(page: Page, done: () => Promise<boolean>, limitMs: number): Promise<void> {
  await page.keyboard.down('KeyD');
  for (let i = 0, end = Date.now() + limitMs; Date.now() < end && !await done(); i++) { const lane = Math.floor(i / 3) % 2 ? 'KeyW' : 'KeyS'; await Promise.all([page.keyboard.press('Space', { delay: 60 }), page.keyboard.press(lane, { delay: 260 })]); }
  await page.keyboard.up('KeyD');
}
const state = (page: Page) => page.evaluate(() => (window as any).sgmo()) as Promise<any>;

async function visit(world: Mission['world']): Promise<void> {
  const laps: string[] = []; let t = Date.now(); const lap = (n: string) => { laps.push(`${n} ${((Date.now() - t) / 1000).toFixed(1)}`); t = Date.now(); };
  try {
    const { page, errors } = await enter(PORT, { world, level: 1 });
    lap('load');
    await advance(page, async () => (await state(page)).enemies.length > 0, 9000);
    await page.keyboard.down('KeyJ'); await sleep(900);
    await page.screenshot({ path: `${OUT}/world-${world}-1.png` });
    lap('walk');
    const d = await state(page);
    if (previews) {
      await page.addStyleTag({ content: '.hud { visibility: hidden }' });
      await page.setViewportSize({ width: 480, height: 270 });
      await sleep(500);
      await page.screenshot({ path: `client/src/assets/worlds/${world}.jpg`, type: 'jpeg', quality: 78 });
    }
    await page.context().close();
    const last = await enter(PORT + 1, { world, level: 5 });
    lap('load');
    await advance(last.page, async () => (await state(last.page)).enemies.length > 0, 9000);
    await sleep(1500);
    await last.page.screenshot({ path: `${OUT}/world-${world}-boss.png` });
    lap('walk');
    const b = await state(last.page);
    await last.page.context().close();
    errors.push(...last.errors);
    const boss = b.enemies.some((e: any) => WORLDS.find((w) => w.id === world)!.boss === e.kind);
    if (errors.length || !boss) failed = true;
    console.log(`${errors.length || !boss ? 'FAIL' : 'PASS'}  ${world}: ${d.enemies.map((e: any) => e.kind).join(' ') || 'no enemies in view'}; boss ${boss ? 'present' : 'MISSING'}; ${d.draws} draws, ${d.triangles} triangles; boss ${b.draws} draws; seconds: ${laps.join(', ')} ${errors.slice(0, 2).join(' | ')}`);
  } catch (e) { failed = true; console.log(`FAIL  ${world}: ${(e as Error).message.split('\n').slice(0, 2).join(' ')}`); }
}
// A few at a time: more would make the graphics card, and the measurements, slow.
const queue = chosen.map((w) => w.id);
await Promise.all([0, 1].map(async () => { for (let id = queue.shift(); id; id = queue.shift()) await visit(id); }));
await browser.close();
for (const s of servers) s.kill();
process.exitCode = failed ? 1 : 0;
