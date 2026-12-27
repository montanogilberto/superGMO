import gaelPortrait from '../assets/gael-soldier.png';
import gilbertitoPortrait from '../assets/gilbertito.png';

export interface Character { name: string; portrait: string }
/** The two main characters, by player slot. Their models are in players.ts. */
export const ROSTER: readonly [Character, Character] = [
  { name: 'Gael Soldier', portrait: gaelPortrait },
  { name: 'Gilbertito Soldier', portrait: gilbertitoPortrait },
];
