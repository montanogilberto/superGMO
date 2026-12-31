import { useIonToast } from '@ionic/react';
import { alertCircle, checkmarkCircle, helpCircle, home } from 'ionicons/icons';
import { ApiError } from '../api/roomsApi';
import type { StringKey } from '../i18n/strings';
import { useT } from '../i18n/useT';

/** Messages and short confirmations. The house rule is toasts, never alert dialogs. */
export function useNotify() {
  const [present, dismiss] = useIonToast();
  const t = useT();
  return {
    error: (e: unknown) => {
      const key = `err_${e instanceof ApiError ? e.code : 'SERVER_ERROR'}` as StringKey;
      void present({ message: t(key), color: 'danger', icon: alertCircle, duration: 4500, position: 'top' });
    },
    say: (key: StringKey, color: 'success' | 'danger' = 'success') => { void present({ message: t(key), color, icon: color === 'success' ? checkmarkCircle : alertCircle, duration: 3500, position: 'top' }); },
    confirm: (key: StringKey, yes: () => void) => {
      void present({ message: t(key), color: 'light', icon: helpCircle, position: 'top', buttons: [{ text: t('no'), role: 'cancel' }, { text: t('yes'), handler: () => { yes(); } }] });
    },
    /** Leaving a match: to this game's menu, or to the menu of games. */
    confirmLeave: (yes: () => void, toHome: () => void) => {
      void present({ message: t('confirmLeave'), color: 'light', icon: helpCircle, position: 'top', layout: 'stacked', buttons: [{ text: t('no'), role: 'cancel' }, { text: t('home'), icon: home, handler: () => { toHome(); } }, { text: t('yes'), handler: () => { yes(); } }] });
    },
    dismiss,
  };
}
