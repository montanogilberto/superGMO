import { LEVELS_PER_WORLD, WORLDS, emptyProgress, type WorldId } from '@sgmo/shared';
import { ProgressVault } from '../server/src/ProgressVault.ts';

/** Only for servers that the tests start themselves. */
export const TEST_SECRET = 'only-for-local-tests';

/** Progress as the server would sign it: everything won, or everything before that level. */
export function campaignToken(until: 'all' | { world: WorldId; level: number }): string {
  const p = emptyProgress();
  for (const { id } of WORLDS) {
    if (until !== 'all' && until.world === id) { p.cleared[id] = until.level - 1; break; }
    p.cleared[id] = LEVELS_PER_WORLD;
  }
  return new ProgressVault(TEST_SECRET).seal(p, null);
}
