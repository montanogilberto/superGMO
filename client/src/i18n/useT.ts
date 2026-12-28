import type { WorldId } from '@sgmo/shared';
import { settings } from '../utils/settings';
import { useStore } from '../utils/store';
import { STRINGS, type StringKey } from './strings';
import { WORLD_TEXT, type WorldText } from './worlds';

export type T = (key: StringKey) => string;
export function useT(): T {
  const { lang } = useStore(settings);
  return (key) => STRINGS[lang][key];
}
export function useWorldText(): (world: WorldId) => WorldText {
  const { lang } = useStore(settings);
  return (world) => WORLD_TEXT[lang][world];
}
