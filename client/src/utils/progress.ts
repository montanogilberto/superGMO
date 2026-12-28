import { emptyProgress, parseProgress, type Progress } from '@sgmo/shared';
import { Store } from './store';

const KEY = 'sgmo.progress';
/** Progress another server signed: kept, in case that server comes back. */
const ASIDE_KEY = 'sgmo.progress.aside';

/** `token` is signed by the server, which is the only one that can change it. `progress` is the same data, only to show it. */
export interface Campaign { token: string | null; progress: Progress }

export function readToken(token: string | null): Campaign {
  try {
    if (!token) return { token: null, progress: emptyProgress() };
    const body = atob(token.split('.')[0]!.replace(/-/g, '+').replace(/_/g, '/'));
    return { token, progress: parseProgress((JSON.parse(body) as { p?: unknown }).p) };
  } catch { return { token: null, progress: emptyProgress() }; }
}
function load(): Campaign {
  try { return readToken(localStorage.getItem(KEY)); } catch { return readToken(null); }
}
export const campaign = new Store<Campaign>(load());
// Another tab may win a level too.
if (typeof addEventListener === 'function') addEventListener('storage', (e) => { if (e.key === KEY) campaign.set(load()); });

export function saveProgress(token: string): void {
  campaign.set(readToken(token));
  try { localStorage.setItem(KEY, token); } catch { /* private mode: keep it for this visit */ }
}

/** The server does not accept it: start over, without destroying it. */
export function setProgressAside(): void {
  const { token } = campaign.get();
  campaign.set(readToken(null));
  try { if (token) localStorage.setItem(ASIDE_KEY, token); localStorage.removeItem(KEY); } catch { /* private mode */ }
}
