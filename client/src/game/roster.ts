import type { CharacterId } from '@sgmo/shared';
import gaelPortrait from '../assets/gael-soldier.png';
import gilbertitoPortrait from '../assets/gilbertito-boy.png';

export interface Character { name: string; portrait: string }
/** The two main characters. Their models are in players.ts. */
export const ROSTER: Readonly<Record<CharacterId, Character>> = {
  gael: { name: 'Gael Soldier', portrait: gaelPortrait },
  gilbertito: { name: 'Gilbertito Soldier', portrait: gilbertitoPortrait },
};
