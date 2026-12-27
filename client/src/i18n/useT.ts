import { settings } from '../utils/settings';
import { useStore } from '../utils/store';
import { STRINGS, type StringKey } from './strings';

export type T = (key: StringKey) => string;
export function useT(): T {
  const { lang } = useStore(settings);
  return (key) => STRINGS[lang][key];
}
