import type { GameMode } from '@sgmo/shared';
import { Store } from './store';

/** Camera chosen in the menu, for the next match this player creates. */
export const gameMode = new Store<GameMode>('side');
