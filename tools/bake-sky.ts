// Makes client/src/game/sky.bin: the game draws the reflections of its sky, and this saves them. Run after changing the sky in lighting.ts.
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { startMatch } from '../e2e/menu.ts';

const PORT = 28900;
/** Its own build, so it never disturbs `client/dist`. */
const BUILD = 'node_modules/bake-sky-build';
const server = spawn('node', ['--import', 'tsx', 'server/src/index.ts'], { env: { ...process.env, PORT: String(PORT), CLIENT_DIR: BUILD, STORY: 'off' }, stdio: ['ignore', 'pipe', 'inherit'] });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.text()); });
  page.on('pageerror', (e) => console.log(e.message));
  await page.route(/sky.*\.bin/, (r) => r.abort()); // without the file, the game makes the reflections itself
  await page.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  await page.goto(`http://localhost:${PORT}`);
  await startMatch(page, 'solo'); // the first world, the only one whose reflections are baked
  await page.waitForFunction(() => 'sgmoEngine' in window, null, { timeout: 60_000 });
  const { key, levels } = await page.evaluate(() => {
    const { renderer, scene, world: { lighting } } = (window as unknown as { sgmoEngine: any }).sgmoEngine;
    const gl: WebGL2RenderingContext = renderer.getContext();
    const texture: WebGLTexture = renderer.properties.get(scene.environment).__webglTexture;
    const fb = gl.createFramebuffer();
    const levels: number[][] = [];
    for (let l = 2; l < 6; l++) for (let f = 0; f < 6; f++) {
      const size = 256 >> l;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, texture, l);
      const px = new Float32Array(size * size * 4);
      gl.readPixels(0, 0, size, size, gl.RGBA, gl.FLOAT, px);
      levels.push([...px]);
    }
    renderer.resetState();
    return { key: lighting.key as string, levels };
  });
  const { DataUtils } = await import('three');
  const half = levels.flatMap((px) => px.filter((_, i) => i % 4 < 3).map((v) => DataUtils.toHalfFloat(v)));
  if (half.length !== 6 * (64 ** 2 + 32 ** 2 + 16 ** 2 + 8 ** 2) * 3 || !half.some((v) => v > 0)) throw new Error('the picture is empty');
  const name = Buffer.from(key.padEnd(Math.ceil(key.length / 4) * 4));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(name.length);
  const file = Buffer.concat([length, name, Buffer.from(Uint16Array.from(half).buffer)]);
  writeFileSync('client/src/game/sky.bin', file);
  console.log(`client/src/game/sky.bin: ${file.length} bytes, ${key}`);
} finally { await browser.close(); server.kill(); }
