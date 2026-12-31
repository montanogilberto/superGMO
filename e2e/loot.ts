/**
 * Fights bosses in a real Chrome: what they drop is seen on the ground, is picked up by walking to it, and works; the phases are shown.
 *   npx tsx e2e/loot.ts
 * Requires `npm run build`.
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { WEAPON_RANK, isWeapon, type PickupKind, type WeaponId, type WorldId } from '@sgmo/shared';
import { chromium, type Page } from 'playwright-core';
import { campaignToken, TEST_SECRET } from './campaign.ts';
import { startMatch } from './menu.ts';

const OUT = 'e2e/artifacts';
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.E2E_PORT ?? 28141);
const server = spawn('node', ['server/dist/index.js'], {
  stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, STORY: 'off', PORT: String(PORT), DEBUG_START_ZONE: '99', PROGRESS_SECRET: TEST_SECRET, CREATE_LIMIT_PER_MINUTE: '100', MAX_ROOMS_PER_IP: '100' },
});
process.on('exit', () => server.kill());
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = false;
const check = (ok: boolean, what: string) => { console.log(`${ok ? '✓' : '✗'} ${what}`); if (!ok) failed = true; };
/** What a player would walk to: not healing with full health, nor a worse weapon. */
const wanted = (kind: PickupKind, me: { hp: number; weapon: WeaponId }) => kind === 'heal' || kind === 'health' ? me.hp < 100 : !isWeapon(kind) || (WEAPON_RANK[kind] > WEAPON_RANK[me.weapon]);
const state = (page: Page) => page.evaluate(() => (window as any).sgmo()) as Promise<any>;

async function fight(world: WorldId, mode: 'side' | 'shoulder', viewport: { width: number; height: number }): Promise<void> {
  const name = `${world} (${mode})`;
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript((t) => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); localStorage.setItem('sgmo.progress', t); }, campaignToken('all'));
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' || /THREE/.test(m.text())) errors.push(m.text().slice(0, 300)); });
  await page.goto(`http://localhost:${PORT}/`);
  await startMatch(page, 'solo', { mode, level: 'campaign', mission: { world, level: 5 } });
  await page.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 120_000 });
  check((await state(page)).mode === mode, `${name}: plays in this mode`);

  const held = new Set<string>();
  const hold = async (keys: string[]) => {
    for (const k of [...held]) if (!keys.includes(k)) { held.delete(k); await page.keyboard.up(k); }
    for (const k of keys) if (!held.has(k)) { held.add(k); await page.keyboard.down(k); }
  };
  const taken = new Set<string>();
  const phases = new Set<string>();
  const shots = new Set<string>();
  const shoot = async (what: string) => { if (shots.has(what)) return; shots.add(what); await page.screenshot({ path: `${OUT}/loot-${world}-${mode}-${what}.png` }); };
  let dropped = 0;
  let undrawn = 0;
  let chips = 0;
  let healed = false;
  let before: any = null;
  for (const end = Date.now() + 100_000; Date.now() < end;) {
    const s = await state(page);
    if (s.phase !== 'playing' || s.zone > 2 && s.enemies.length === 0 && phases.size > 0) break;
    const me = s.players[0];
    const boss = s.enemies.find((e: any) => e.phase > 0);
    if (boss) {
      phases.add((await page.getByTestId('boss-phase').getAttribute('data-phase', { timeout: 500 }).catch(() => null)) ?? '');
      if (boss.exposed) await shoot('weak');
      if (s.pickups.length > 0 && boss.hp < boss.maxHp * 0.85) await shoot('drop');
    } else if (phases.size > 0) break;
    dropped = Math.max(dropped, s.pickups.length);
    undrawn += s.pickups.filter((p: any) => !p.drawn).length;
    if (before) for (const [k, v] of Object.entries(me.buffs as Record<string, number>)) if (v > before.buffs[k]) taken.add(k);
    if (before && me.hp > before.hp && me.status === 'alive' && before.status === 'alive') healed = true;
    taken.add(me.weapon);
    before = me;
    chips = Math.max(chips, await page.locator('.buffs li').count());
    if (Object.values(me.buffs as Record<string, number>).some((v) => v > 0)) await shoot('buff');

    const near = s.pickups.filter((p: any) => wanted(p.kind, me)).sort((a: any, b: any) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    const target = near ?? (boss ? { x: boss.x - 8, z: Math.sin(Date.now() / 900) * 4 } : { x: me.x + 5, z: 0 });
    const [dx, dz] = [target.x - me.x, target.z - me.z];
    if (mode === 'shoulder' && boss) {
      // Looks at the boss, or at its weak point, as the mouse would.
      await page.evaluate(([yaw, pitch]) => { const { look } = (window as any).sgmoEngine.input; look.yaw = yaw; look.pitch = pitch; }, [Math.atan2(boss.z - me.z, boss.x - me.x), 0.05]);
    }
    // In third person the keys follow the view.
    const yaw = mode === 'shoulder' && boss ? Math.atan2(boss.z - me.z, boss.x - me.x) : 0;
    const [ahead, right] = [dx * Math.cos(yaw) + dz * Math.sin(yaw), -dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    const keys = ['KeyJ'];
    if (mode === 'side') { if (Math.abs(dx) > 0.4) keys.push(dx > 0 ? 'KeyD' : 'KeyA'); if (Math.abs(dz) > 0.4) keys.push(dz > 0 ? 'KeyS' : 'KeyW'); }
    else { if (Math.abs(ahead) > 0.4) keys.push(ahead > 0 ? 'KeyW' : 'KeyS'); if (Math.abs(right) > 0.4) keys.push(right > 0 ? 'KeyD' : 'KeyA'); }
    if (Date.now() % 2600 < 160) keys.push('Space');
    await hold(keys);
    await page.waitForTimeout(60);
  }
  await hold([]);
  const s = await state(page);
  phases.delete('');
  console.log(`  ${name}: phases ${[...phases]} · used ${[...taken]} · on the ground at once ${dropped} · lives/hp ${s.players[0].hp} · zone ${s.zone} · ${s.phase}`);
  check(undrawn === 0 && dropped > 0, `${name}: everything on the ground is drawn`);
  check(['1', '2', '3', '4'].every((n) => phases.has(n)), `${name}: the four phases are shown`);
  check([...taken].some((k) => ['power', 'energy', 'guard', 'haste', 'crit'].includes(k)) && chips > 0, `${name}: advantages are picked up and shown on the card`);
  check([...taken].some((k) => ['plasma', 'rail', 'storm', 'omega'].includes(k)), `${name}: an upgraded weapon is picked up and used`);
  console.log(`  ${name}: healed ${healed}`);
  check(!s.enemies.some((e: any) => e.phase > 0) && s.phase !== 'gameover', `${name}: the boss is defeated`);
  check(errors.length === 0, `${name}: no errors ${errors.slice(0, 3).join(' | ')}`);
  await ctx.close();
}

await Promise.all([
  fight('beach', 'side', { width: 1280, height: 720 }), fight('snow', 'shoulder', { width: 1280, height: 720 }), fight('desert', 'side', { width: 844, height: 390 }),
].map((run) => run.catch((e: unknown) => check(false, String(e)))));
await browser.close();
server.kill();
process.exit(failed ? 1 : 0);
