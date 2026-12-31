import { session } from '../net/GameSession';
import { HOME_URL } from './appEnv';
import { Store } from './store';

/** After this long without leaving the page (the player stopped the load), the buttons work again. */
const GIVE_UP_MS = 30_000;

/** On the way to the menu of games: the page stays on screen until the other one answers. */
export const goingHome = new Store(false);

/** Closes the match, if there is one, and opens the menu of games in this tab. Nothing about the player goes in the address. */
export async function goHome(): Promise<void> {
  if (goingHome.get()) return;
  goingHome.set(true);
  try { await session.leave(); } catch (e) { console.warn('[home] the match did not close cleanly', e); }
  const ready = () => { clearTimeout(timer); removeEventListener('pageshow', ready); goingHome.set(false); };
  const timer = setTimeout(ready, GIVE_UP_MS);
  addEventListener('pageshow', ready); // the browser's Back button may bring this same page back
  window.location.assign(HOME_URL);
}
