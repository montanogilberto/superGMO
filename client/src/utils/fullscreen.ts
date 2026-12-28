import { Store } from './store';

/** Whether the game fills the screen. Follows the browser, which also closes it by itself (Esc, back gesture). */
export const fullscreen = new Store(false);
/** iPhone browsers don't offer it to web pages. */
export const canFullscreen = (): boolean => document.fullscreenEnabled === true;

/** The whole page, not only the game: messages and the other pages must show too. */
const open = (): Promise<void> => document.documentElement.requestFullscreen({ navigationUI: 'hide' });

let busy = false;
/** Opens or closes it. Rejects when the browser refuses. */
export async function toggleFullscreen(): Promise<void> {
  if (busy || !canFullscreen()) return;
  busy = true;
  try { await (document.fullscreenElement ? document.exitFullscreen() : open()); } finally { busy = false; }
}

/** Keeps `fullscreen` up to date, and fills the screen when a phone is turned sideways until it is turned back. Returns how to stop. */
export function watchFullscreen(): () => void {
  const abort = new AbortController();
  const o = { signal: abort.signal };
  /** Opened by turning the phone, so turning it back closes it. */
  let byTurning = false;
  /** The browser wanted a touch first: the next one opens it. */
  let onTouch = false;

  const update = () => { fullscreen.set(document.fullscreenElement !== null); if (!document.fullscreenElement) byTurning = false; };
  document.addEventListener('fullscreenchange', update, o);
  update();

  const enter = () => { open().then(() => { byTurning = true; onTouch = false; }, () => undefined); };
  // The device's own orientation: the shape of the page also changes when the keyboard opens.
  const orientation = screen.orientation as ScreenOrientation | undefined;
  if (canFullscreen() && orientation && matchMedia('(pointer: coarse)').matches) {
    orientation.addEventListener('change', () => {
      const sideways = orientation.type.startsWith('landscape');
      onTouch = sideways && !document.fullscreenElement;
      if (onTouch) enter();
      else if (!sideways && byTurning && document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    }, o);
    addEventListener('pointerup', (e) => {
      if (!onTouch) return;
      onTouch = false;
      // The button opens it by itself; doing both would close it again.
      if (!document.fullscreenElement && !(e.target instanceof Element && e.target.closest('.fullscreen'))) enter();
    }, { ...o, capture: true });
  }
  return () => abort.abort();
}
