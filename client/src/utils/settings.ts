import type { CharacterId, LoadoutId } from '@sgmo/shared';
import type { Lang } from '../i18n/strings';
import { Store } from './store';

export interface Settings { lang: Lang; name: string; /** null = never chosen. */ character: CharacterId | null; loadout: LoadoutId; /** Has entered a game with a character and a weapon: the menu doesn't ask for them again. */ equipped: boolean; volume: number; music: number; voiceVolume: number; quality: 'low' | 'medium' | 'high' }
const KEY = 'sgmo.settings';
const defaults: Settings = { lang: 'es', name: '', character: null, loadout: 'rifle', equipped: false, volume: 0.6, music: 0.5, voiceVolume: 1, quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'high' };

function load(): Settings {
  try { return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }; } catch { return defaults; }
}
export const settings = new Store<Settings>(load());
export function updateSettings(patch: Partial<Settings>): void {
  const next = { ...settings.get(), ...patch };
  settings.set(next);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: keep it for this visit */ }
}
