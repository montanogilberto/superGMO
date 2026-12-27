import type { CharacterId } from '@sgmo/shared';
import gaelPortrait from '../assets/gael-portrait.webp';
import gilbertitoPortrait from '../assets/gilbertito-portrait.webp';

export interface Character { name: string; portrait: string }
/** The two main characters. Their models are in players.ts. */
export const ROSTER: Readonly<Record<CharacterId, Character>> = {
  gael: { name: 'Gael Soldier', portrait: gaelPortrait },
  gilbertito: { name: 'Gilbertito Soldier', portrait: gilbertitoPortrait },
};
