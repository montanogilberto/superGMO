const KEY = 'sgmo.training';

const dayOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/** Saves a finished training and returns today's best time, in seconds. Every day starts from zero. Kept on this device only. */
export function recordTraining(seconds: number, now = new Date(), storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): number {
  const day = dayOf(now);
  let best = seconds;
  try {
    const saved = JSON.parse(storage.getItem(KEY) ?? 'null') as { day?: unknown; best?: unknown } | null;
    if (saved?.day === day && typeof saved.best === 'number') best = Math.min(best, saved.best);
    storage.setItem(KEY, JSON.stringify({ day, best }));
  } catch { /* private mode or damaged data: this run is the best one known */ }
  return best;
}

/** 83.4 -> 1:23.4 */
export function clockText(seconds: number, tenths = false): string {
  const total = tenths ? Math.round(seconds * 10) / 10 : Math.floor(seconds);
  const rest = total % 60;
  return `${Math.floor(total / 60)}:${(tenths ? rest.toFixed(1) : String(rest)).padStart(tenths ? 4 : 2, '0')}`;
}
