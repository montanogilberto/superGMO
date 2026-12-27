import { useIonRouter } from '@ionic/react';
import { useT } from '../../../i18n/useT';
import { settings, updateSettings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';

export function useOptions() {
  const t = useT();
  const router = useIonRouter();
  return { t, values: useStore(settings), update: updateSettings, back: () => router.push('/', 'back', 'replace') };
}
export type OptionsVM = ReturnType<typeof useOptions>;
