import { LEVELS, medalOf, type LevelId, type Medal } from '@sgmo/shared';

const KEY = 'sgmo.worlds';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Best flag of each world, in points. Kept on this device only. */
function read(storage: Store): Partial<Record<LevelId, number>> {
  try {
    const saved = JSON.parse(storage.getItem(KEY) ?? '{}') as Record<string, unknown> | null;
    return Object.fromEntries((Object.keys(LEVELS) as LevelId[]).flatMap((id) => { const v = saved?.[id]; return typeof v === 'number' && v > 0 ? [[id, v]] : []; }));
  } catch { return {}; }
}

/** The map shows each world's best medal; worlds without a flag are missing. */
export function worldMedals(storage: Store = localStorage): Partial<Record<LevelId, Medal>> {
  return Object.fromEntries(Object.entries(read(storage)).map(([id, points]) => [id, medalOf(points)]));
}

/** Saves the flag taken at the end of a level, unless an earlier one was better. */
export function recordFlag(level: LevelId, points: number, storage: Store = localStorage): void {
  const best = read(storage);
  if (points <= (best[level] ?? 0)) return;
  try { storage.setItem(KEY, JSON.stringify({ ...best, [level]: points })); } catch { /* private mode: not remembered */ }
}
