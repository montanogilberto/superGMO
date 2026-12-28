import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
const OUT = process.argv[2]!;
const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: '28040', DEBUG_START_ZONE: '3' } });
await new Promise<void>((r) => server.stdout!.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() !== 'log') console.log(m.type(), m.text().slice(0, 200)); });
  await p.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  await p.goto('http://localhost:28040');
  await p.getByTestId('mode-shoulder').click(); await p.getByTestId('menu-solo').click();
  await p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60000 });
  await p.mouse.click(640, 360); await p.keyboard.down('KeyW');
  const seen: Record<string, number> = {}; const end = Date.now() + 25000;
  // Longest gap between frames while the boss appears.
  await p.evaluate(`(()=>{let l=performance.now();window.gap=0;requestAnimationFrame(function f(t){window.gap=Math.max(window.gap,t-l);l=t;requestAnimationFrame(f)})})()`);
  while (Date.now() < end) {
    const d = await p.evaluate(() => (window as any).sgmo()); const b = d.enemies.find((e: any) => e.kind === 'boss');
    if (b && b.x - d.me.x < 9) await p.keyboard.up('KeyW');
    if (b && b.x - d.me.x < 14) { const k = b.anim; seen[k] = (seen[k] ?? 0) + 1; if (seen[k]! <= 2) { await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}/${k}${seen[k]}.png` }); console.log(k, 'gap', await p.evaluate(() => Math.round((window as any).gap)), 'tris', d.triangles, 'draws', d.draws, 'gpu', d.gpuMs); } }
    if (d.phase !== 'playing' || Object.values(seen).filter((n) => n >= 2).length >= 3) break;
    await p.waitForTimeout(120);
  }
  console.log(JSON.stringify(seen));
} finally { await browser.close(); server.kill(); }
