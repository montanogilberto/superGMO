import { GAME_SERVER_URL } from '../utils/appEnv';

const BEAT_MS = 25_000;

/** Counts this page among the people playing, in any mode, while it is on screen. The id is random and forgotten on closing. */
export function announcePresence(): void {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const url = `${GAME_SERVER_URL}/api/presence/${id}`;
  // Nothing in the game depends on this: without a server, or offline, it is simply not counted.
  const send = (to: string) => { void fetch(to, { method: 'POST', keepalive: true }).catch(() => undefined); };
  let timer: ReturnType<typeof setInterval> | undefined;
  const update = () => {
    if (document.hidden === (timer === undefined)) return;
    if (document.hidden) { clearInterval(timer); timer = undefined; send(`${url}/leave`); return; }
    send(url);
    timer = setInterval(() => send(url), BEAT_MS);
  };
  document.addEventListener('visibilitychange', update);
  update();
}
