/**
 * Presses the buttons the other scripts don't: options, how to play, invitation, lobby, touch pads, leaving and playing again.
 *   npx tsx e2e/buttons.ts    needs `npm run build`
 */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium, type BrowserContextOptions, type Page } from 'playwright-core';
import { startMatch, type MatchChoices } from './menu.ts';

const PORT = Number(process.env.E2E_PORT ?? 28050);
const URL_ = `http://localhost:${PORT}`;
const OUT = 'e2e/artifacts';
/** Where "Inicio" leads in a build without VITE_HOME_URL. Answered here, never by the real site. */
const HOME = 'https://manugames.azurewebsites.net';
mkdirSync(OUT, { recursive: true });
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) process.exitCode = 1; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['server/dist/index.js'], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, PORT: String(PORT), STORY: 'off', CREATE_LIMIT_PER_MINUTE: '60', REDEEM_LIMIT_PER_MINUTE: '60' } });
await new Promise<void>((r) => server.stdout.on('data', (d: Buffer) => { if (String(d).includes('listening')) r(); }));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const errors: string[] = [];
const phone: BrowserContextOptions = { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

async function open(name: string, o: BrowserContextOptions = {}): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['clipboard-read', 'clipboard-write'], ...o });
  await ctx.route(`${HOME}/**`, (r) => r.fulfill({ contentType: 'text/html', body: '<h1>manuGames</h1>' }));
  await ctx.addInitScript(() => { localStorage.setItem('sgmo.debug', '1'); localStorage.setItem('sgmo.opening', 'seen'); });
  const p = await ctx.newPage();
  p.setDefaultTimeout(12_000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
  await p.goto(URL_);
  return p;
}
const page = (p: Page) => p.locator('.ion-page:not(.ion-page-hidden)').last();
const see = (p: Page, t: string) => p.locator(`.ion-page:not(.ion-page-hidden) [data-testid="${t}"]`);
/** By the text on it, like a player reads it. */
const button = (p: Page, text: string) => p.locator('.ion-page:not(.ion-page-hidden) ion-button').filter({ hasText: new RegExp(`^\\s*${text}\\s*$`) });
const answer = (p: Page, text: string) => p.locator('ion-toast').getByRole('button', { name: text }).last().click();
const noToast = (p: Page) => p.locator('ion-toast').first().waitFor({ state: 'detached' });
const saved = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('sgmo.settings') ?? '{}')) as Promise<any>;
const dbg = (p: Page) => p.evaluate(() => (window as any).sgmo?.()) as Promise<any>;
const playing = (p: Page) => p.waitForFunction(() => (window as any).sgmo?.()?.phase === 'playing', null, { timeout: 60_000 });
const becomes = (p: Page, js: string, ms = 4000) => p.waitForFunction(js, null, { timeout: ms }).then(() => true, () => false);
const disabled = (p: Page, t: string) => see(p, t).evaluate((b) => (b as HTMLButtonElement).disabled);

async function menus(): Promise<void> {
  const p = await open('menus');
  await button(p, 'Cómo jugar').click();
  await page(p).locator('.how').waitFor();
  check(await page(p).locator('.how dt').count() === 10, 'how to play opens with its ten sections');
  await button(p, 'Volver').click();
  await see(p, 'menu-solo').waitFor();

  await button(p, 'Opciones').click();
  await page(p).locator('.options').waitFor();
  await page(p).locator('.options ion-input input').fill('Ana');
  for (const [value, text] of [['low', 'Baja'], ['medium', 'Media'], ['high', 'Alta']] as const) {
    await page(p).locator('ion-segment-button').filter({ hasText: text }).click();
    await becomes(p, `JSON.parse(localStorage.getItem('sgmo.settings')).quality === '${value}'`).then((ok) => check(ok, `options: quality ${text}`));
  }
  for (const [i, key] of ['volume', 'music', 'voiceVolume'].entries()) {
    const box = (await page(p).locator('ion-range').nth(i).boundingBox())!;
    await p.mouse.click(box.x + box.width * 0.25, box.y + box.height - 18); await sleep(200);
    const value = (await saved(p))[key];
    check(value > 0.1 && value < 0.4, `options: ${key} follows the slider (${value})`);
  }
  await page(p).locator('ion-segment-button').filter({ hasText: 'English' }).click();
  await button(p, 'Back').waitFor();
  check(true, 'options: English changes the texts at once');
  await p.screenshot({ path: `${OUT}/buttons-options.png` });
  await p.reload();
  await button(p, 'Back').waitFor();
  check(await page(p).locator('.options ion-input input').inputValue() === 'Ana', 'options: everything survives a reload');
  await page(p).locator('ion-segment-button').filter({ hasText: 'Español' }).click();
  await button(p, 'Volver').click();
  await see(p, 'menu-code').click();
  check(await disabled(p, 'join'), 'join: disabled without a complete code');
  check(await see(p, 'name-input').locator('input').inputValue() === 'Ana', 'join: knows the name from the options');
  await see(p, 'code-input').locator('input').fill('zz9zz9');
  await see(p, 'join').click();
  await p.locator('ion-toast').first().waitFor();
  check(!await disabled(p, 'join'), 'join: a wrong code explains it and lets the player try again');
  await button(p, 'Volver').click();
  await see(p, 'menu-solo').click();
  for (const t of ['character', 'weapon']) {
    check(await see(p, 'wizard').getAttribute('data-step') === t, `wizard: step ${t}`);
    for (const id of t === 'character' ? ['gilbertito', 'grom', 'zul', 'gael'] : ['heavy', 'rifle']) { await see(p, `${t}-${id}`).click(); check(await see(p, `${t}-${id}`).locator('input').isChecked(), `wizard: ${id} can be chosen`); }
    await see(p, 'wizard-next').click();
  }
  for (const id of ['level-bootcamp', 'level-map', 'level-campaign', 'mode-shoulder', 'mode-side']) { await see(p, id).click(); check(await see(p, id).locator('input').isChecked(), `wizard: ${id} can be chosen`); }
  for (let i = 0; i < 3; i++) await see(p, 'wizard-back').click();
  await see(p, 'menu-solo').waitFor();
  check(true, 'wizard: Volver returns step by step to the menu');
  for (const path of ['/play', '/lobby', '/nothing-here']) { await p.goto(URL_ + path); await see(p, 'menu-solo').waitFor(); }
  check(true, 'addresses without a match lead to the menu');
  await p.context().close();
}

const atHome = (p: Page) => p.waitForURL(`${HOME}/`).then(() => true, () => false);
/** "Inicio": from the menu, in the middle of a match and at the end of one. */
async function home(): Promise<void> {
  const p = await open('home', phone);
  await see(p, 'home').waitFor();
  const box = (await see(p, 'home').boundingBox())!; const logo = (await page(p).locator('.logo').boundingBox())!;
  check(box.x >= 0 && box.y >= 0 && box.y + box.height <= 390 && box.x + box.width <= logo.x, 'home: fits in the menu of a phone held sideways');
  await p.screenshot({ path: `${OUT}/buttons-home-menu.png` });
  await see(p, 'home').click();
  check(await atHome(p), 'home: the menu leads to the menu of games, with nothing added to the address');
  await p.goBack();
  await see(p, 'menu-solo').waitFor();
  check(!await disabled(p, 'home'), 'home: the browser\'s Back button returns to a menu that works');
  await p.context().close();

  const { host, guest } = await pair('home');
  await begin(host, guest);
  await page(guest).locator('.exit').click();
  await guest.locator('ion-toast').getByRole('button', { name: 'Inicio' }).waitFor(); await sleep(500);
  await guest.screenshot({ path: `${OUT}/buttons-home-leave.png` });
  check((await dbg(guest)).phase === 'playing', 'home: a match asks before leaving');
  await answer(guest, 'Inicio');
  check(await atHome(guest), 'home: from a match, on a phone');
  await page(host).getByText('Tu compañero salió de la partida').waitFor();
  check(true, 'home: the teammate is told');
  await guest.goto(URL_);
  await see(guest, 'menu-solo').waitFor();
  check(await guest.evaluate(() => sessionStorage.getItem('sgmo.reconnect')) === null, 'home: the match is closed for whoever left');
  await host.context().close(); await guest.context().close();
}

async function pair(name: string, choices: MatchChoices = {}): Promise<{ host: Page; guest: Page }> {
  const host = await open(`${name} host`);
  await startMatch(host, 'online', choices);
  const code = await see(host, 'invite-code').innerText();
  const guest = await open(`${name} guest`, phone);
  await guest.goto(`${URL_}/join/${code}`);
  await see(guest, 'name-input').locator('input').fill('Beto');
  await see(guest, 'join').click();
  await see(guest, 'ready').waitFor();
  return { host, guest };
}
async function begin(host: Page, guest: Page): Promise<void> {
  await see(host, 'ready').click(); await see(guest, 'ready').click();
  await host.waitForFunction(() => document.querySelectorAll('.ion-page:not(.ion-page-hidden) [data-ready="true"]').length === 2);
  await see(host, 'start').click();
  await Promise.all([playing(host), playing(guest)]);
}

async function invitation(): Promise<void> {
  const p = await open('invitation');
  await startMatch(p, 'online');
  await see(p, 'qr').waitFor();
  const code = await see(p, 'invite-code').innerText();
  await see(p, 'copy').click();
  await p.locator('ion-toast').first().waitFor();
  const link = await p.evaluate(() => navigator.clipboard.readText());
  check(/\/join\/[\w-]{43}$/.test(link), 'lobby: copies the invitation link');
  await p.evaluate(() => { window.open = ((u: string) => { (window as any).opened = u; return null; }) as typeof window.open; });
  await button(p, 'Compartir por WhatsApp').click();
  check(await p.evaluate(() => decodeURIComponent((window as any).opened ?? '')).then((u) => u.startsWith('https://wa.me/?text=') && u.includes(link)), 'lobby: WhatsApp gets the link');
  await see(p, 'invite-cancel').click();
  await see(p, 'invite-closed').waitFor();
  const late = await open('late');
  await late.goto(link);
  await see(late, 'join').click();
  await late.locator('ion-toast').first().waitFor();
  check((await late.evaluate(() => String((document.querySelector('ion-toast') as any)?.message))).includes('canceló'), 'lobby: a cancelled invitation is refused with its reason');
  await see(p, 'invite-new').click();
  await see(p, 'invite-code').waitFor();
  check(await see(p, 'invite-code').innerText() !== code, 'lobby: a new invitation replaces it');
  await noToast(p);
  await see(p, 'back').click(); await answer(p, 'Seguir aquí'); await noToast(p);
  check(await see(p, 'ready').isVisible(), 'lobby: Volver asks first, and "Seguir aquí" stays');
  await see(p, 'back').click(); await answer(p, 'Sí, salir');
  await see(p, 'menu-online').waitFor();
  check(true, 'lobby: Volver and "Sí, salir" closes the room');
  await p.context().close(); await late.context().close();
}

async function lobby(): Promise<void> {
  const { host, guest } = await pair('lobby');
  await see(host, 'seat-1').getByText('Beto').waitFor();
  check(true, 'two players: the host sees the name the guest typed');
  check(await disabled(host, 'start') && await see(guest, 'start').count() === 0, 'two players: nobody can start yet, and the guest has no start button');
  await see(guest, 'ready').click();
  await host.locator('.ion-page:not(.ion-page-hidden) [data-testid="seat-1"] [data-ready="true"]').waitFor();
  check(await disabled(host, 'start'), 'two players: one ready is not enough');
  check(await disabled(guest, 'character-change') && await disabled(guest, 'weapon-change'), 'two players: once ready, character and weapon are locked');
  await see(guest, 'ready').click();
  await host.locator('.ion-page:not(.ion-page-hidden) [data-testid="seat-1"] [data-ready="false"]').waitFor();
  check(true, 'two players: "Aún no" takes it back');
  await see(guest, 'cancel').click(); await answer(guest, 'Sí, salir');
  await see(guest, 'menu-online').waitFor();
  await see(host, 'invite-code').waitFor();
  check(true, 'two players: the guest leaves and the host can invite again');
  const code = await see(host, 'invite-code').innerText();
  await guest.goto(`${URL_}/join/${code}`);
  await see(guest, 'join').click();
  await see(guest, 'ready').waitFor();
  await begin(host, guest);
  check(true, 'two players: the guest comes back with the new code and both play');

  await guest.locator('.ion-page:not(.ion-page-hidden) .exit').click(); await answer(guest, 'Seguir aquí'); await noToast(guest);
  check((await dbg(guest)).phase === 'playing', 'two players: the exit button asks first, and "Seguir aquí" stays');
  await guest.locator('.ion-page:not(.ion-page-hidden) .exit').click(); await answer(guest, 'Sí, salir');
  await see(guest, 'menu-online').waitFor();
  await page(host).getByText('Tu compañero salió de la partida').waitFor();
  const x = (await dbg(host)).me.x;
  await host.keyboard.down('KeyD'); await sleep(700); await host.keyboard.up('KeyD');
  check((await dbg(host)).me.x > x + 2, 'two players: when one leaves, the other is told and goes on');
  await host.context().close(); await guest.context().close();
}

async function hostLeaves(): Promise<void> {
  const { host, guest } = await pair('host leaves');
  await see(host, 'cancel').click(); await answer(host, 'Sí, salir');
  await Promise.all([see(host, 'menu-online').waitFor(), see(guest, 'menu-online').waitFor()]);
  check(true, 'two players: "Cancelar sesión" returns both to the menu');
  await host.context().close(); await guest.context().close();
}

/** Third person: the captured mouse must be given back, or the exit button could not be reached. */
async function thirdPerson(): Promise<void> {
  const { host, guest } = await pair('third person', { mode: 'shoulder' });
  await begin(host, guest);
  await host.mouse.click(640, 360);
  check(await becomes(host, 'document.pointerLockElement !== null'), 'third person, two players: a click captures the mouse');
  await host.evaluate(() => document.exitPointerLock()); // what Esc does; a scripted Esc doesn't reach the browser itself
  await see(host, 'aim-hint').waitFor();
  await page(host).locator('.exit').click(); await answer(host, 'Sí, salir');
  await see(host, 'menu-online').waitFor();
  await page(guest).getByText('Tu compañero salió de la partida').waitFor();
  await guest.keyboard.down('KeyW');
  check(await becomes(guest, `sgmo().me.x > ${(await dbg(guest)).me.x + 1.5}`), 'third person, two players: the host leaves and the guest goes on');
  await guest.keyboard.up('KeyW');
  await page(guest).locator('.exit').click(); await answer(guest, 'Sí, salir');
  await see(guest, 'menu-online').waitFor();
  check(true, 'third person, two players: the last one leaves too');
  await host.context().close(); await guest.context().close();
}

/** Every touch pad, in both cameras. */
async function pads(mode: 'side' | 'shoulder'): Promise<void> {
  const p = await open(`pads ${mode}`, phone);
  await startMatch(p, 'solo', { mode });
  await playing(p); await sleep(400);
  const cdp = await p.context().newCDPSession(p);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[] = []) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const middle = async (sel: string) => { const b = (await page(p).locator(sel).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2, id: 1 }; };
  const hold = async (sel: string, until: string) => { await touch('touchStart', [await middle(sel)]); const ok = await becomes(p, until); await touch('touchEnd'); return ok; };
  const hud = await page(p).locator('.touch').boundingBox();
  check(hud !== null, `${mode} phone: the touch controls are shown`);
  check(await hold('.pad-jump', 'sgmo().me.y > 0.4'), `${mode} phone: Saltar`);
  await becomes(p, 'sgmo().me.y < 0.05');
  check(await hold('.pad-crouch', 'sgmo().players[0].crouch') && await becomes(p, '!sgmo().players[0].crouch'), `${mode} phone: Agacharse, and gets up on release`);
  check(await hold('.pad-prone', 'sgmo().players[0].prone') && await hold('.pad-prone', '!sgmo().players[0].prone'), `${mode} phone: Pecho tierra`);
  const x = (await dbg(p)).me.x;
  const s = await middle('.stick');
  await touch('touchStart', [s]); await touch('touchMove', [mode === 'side' ? { ...s, x: s.x + 45 } : { ...s, y: s.y - 45 }]);
  check(await becomes(p, `sgmo().me.x > ${x + 1.5}`), `${mode} phone: the stick walks`);
  await touch('touchEnd');
  if (mode === 'shoulder') {
    const { mag } = await dbg(p);
    check(await hold('.pad-fire', `sgmo().mag < ${mag}`), 'shoulder phone: Disparar');
    check(await hold('.pad-reload', `sgmo().mag === ${mag}`), 'shoulder phone: Recargar');
    check(await hold('.pad-grenade', 'sgmo().grenades === 2'), 'shoulder phone: Granada');
  }
  await p.screenshot({ path: `${OUT}/buttons-pads-${mode}.png` });
  await page(p).locator('.exit').click(); await answer(p, 'Sí, salir');
  await see(p, 'menu-solo').waitFor();
  check(true, `${mode} phone: leaving returns to the menu`);
  await p.context().close();
}

/** Stands among the enemies until every life is gone. */
async function defeat(then: 'again' | 'home' = 'again'): Promise<void> {
  const p = await open(`defeat ${then}`);
  await startMatch(p, 'solo');
  await playing(p);
  await p.keyboard.down('KeyD');
  for (const end = Date.now() + 25_000; Date.now() < end && (await dbg(p)).enemies.length === 0;) { await p.keyboard.press('Space', { delay: 80 }); await sleep(300); }
  await p.keyboard.up('KeyD');
  await see(p, 'result-gameover').waitFor({ timeout: 150_000 });
  if (then === 'home') {
    await p.setViewportSize({ width: 844, height: 390 });
    await see(p, 'home').scrollIntoViewIfNeeded();
    await p.screenshot({ path: `${OUT}/buttons-gameover-phone.png` });
    await see(p, 'home').click();
    check(await atHome(p), 'defeat: "Inicio" leads to the menu of games');
    await p.context().close();
    return;
  }
  check(true, 'defeat: losing every life ends the match');
  check(await page(p).locator('.notice').count() === 0, 'defeat: nothing else is announced over the result, such as a teammate who does not exist');
  await p.screenshot({ path: `${OUT}/buttons-gameover.png` });
  await see(p, 'again').click();
  await playing(p);
  const d = await dbg(p);
  check(await see(p, 'result-gameover').count() === 0 && d.score === 0 && d.players[0].hp === 100, 'defeat: "Jugar de nuevo" starts from zero');
  await p.context().close();
}

const runs = { menus, home, invitation, lobby, hostLeaves, thirdPerson, side: () => pads('side'), shoulder: () => pads('shoulder'), defeat: () => defeat(), defeatHome: () => defeat('home') };
const only = process.argv[2];
// A few at a time: every match draws in 3D.
for (const group of [['menus', 'invitation', 'hostLeaves'], ['lobby', 'defeat'], ['side', 'shoulder'], ['thirdPerson', 'home'], ['defeatHome']] as (keyof typeof runs)[][]) {
  await Promise.all(group.filter((n) => !only || n === only).map((n) => runs[n]().catch(async (e: Error) => {
    check(false, `${n} crashed: ${e.message.split('\n').slice(0, 4).join(' ')}`);
    for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: `${OUT}/buttons-crash-${n}-${i}.png` }).catch(() => undefined);
  })));
}
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 4).join(' | ')}` : ''}`);
await browser.close();
server.kill();
