import type { CharacterId } from '@sgmo/shared';
import gaelPortrait from '../assets/gael-portrait.webp';
import gilbertitoPortrait from '../assets/gilbertito-portrait.webp';
import gromPortrait from '../assets/grom-portrait.webp';
import zulPortrait from '../assets/zul-portrait.webp';

export interface Character { name: string; portrait: string }
/** The playable characters: the two cousins of the story, and two warriors. Their models are in players.ts. */
export const ROSTER: Readonly<Record<CharacterId, Character>> = {
  gael: { name: 'Gael Soldier', portrait: gaelPortrait },
  gilbertito: { name: 'Gilbertito Soldier', portrait: gilbertitoPortrait },
  grom: { name: 'Grom', portrait: gromPortrait },
  zul: { name: 'Zul', portrait: zulPortrait },
};
