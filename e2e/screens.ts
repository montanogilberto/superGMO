/** Photographs the world menu, the room and the results at several sizes. Requires `npm run build`. */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { campaignToken, TEST_SECRET } from './campaign.ts';
import { startMatch } from './menu.ts';

mkdirSync('e2e/artifacts', { recursive: true });
const PORT = process.env.E2E_PORT ?? '28131';
const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, STORY: 'off', PORT, PROGRESS_SECRET: TEST_SECRET, CREATE_LIMIT_PER_MINUTE: '100', MAX_ROOMS_PER_IP: '100' } });
process.on('exit', () => server.kill());
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const token = campaignToken({ world: 'desert', level: 3 });
let bad = 0;
for (const [name, width, height] of [['desktop', 1280, 800], ['landscape', 844, 390], ['portrait', 390, 844]] as const) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: name !== 'desktop' });
  await ctx.addInitScript((t) => { localStorage.setItem('sgmo.progress', t); localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(10_000);
  page.on('pageerror', (e) => { bad++; console.log(name, e.message); });
  page.on('console', (m) => { if (m.type() === 'error' || /THREE/.test(m.text())) { bad++; console.log(name, m.text().slice(0, 300)); } });
  const shot = async (what: string) => {
    await page.waitForTimeout(1200);
    const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('ion-content')].some((c) => c.offsetParent && c.scrollWidth > c.clientWidth + 1));
    if (wide) { bad++; console.log(`${name}/${what}: wider than the screen`); }
    await page.screenshot({ path: `e2e/artifacts/ui-${name}-${what}.png` });
  };
  await page.goto(`http://localhost:${PORT}/worlds`);
  await page.getByTestId('world-play').waitFor();
  await shot('worlds');
  await page.getByTestId('world-next').click();
  await page.getByTestId('world-locked').waitFor();
  await shot('locked');
  await page.goto(`http://localhost:${PORT}/`);
  await startMatch(page, 'online');
  await page.getByTestId('mission').waitFor();
  await shot('lobby');
  await page.getByTestId('change-mission').click();
  await page.getByTestId('worlds-over').waitFor();
  await shot('lobby-worlds');
  await ctx.close();
}
await browser.close();
server.kill();
console.log(bad ? `FAIL ${bad}` : 'PASS screens');
process.exitCode = bad ? 1 : 0;
