const KEY = 'sgmo.opening';

/** The opening cinematic plays by itself only once per device. */
export function openingSeen(): boolean {
  try { return localStorage.getItem(KEY) !== null; } catch { return false; }
}
export function markOpeningSeen(): void {
  try { localStorage.setItem(KEY, 'seen'); } catch { /* private mode: it plays again on the next visit */ }
}
