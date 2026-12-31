import { home } from 'ionicons/icons';
import type { ComponentProps } from 'react';
import { useT } from '../i18n/useT';
import { goHome, goingHome } from '../utils/home';
import { useStore } from '../utils/store';
import { BusyButton } from './BusyButton';
import './HomeButton.css';

/** Back to manuGames, the menu of games. */
export function HomeButton(props: Omit<ComponentProps<typeof BusyButton>, 'busy' | 'icon' | 'onClick' | 'testId'>) {
  const t = useT();
  const busy = useStore(goingHome);
  return <BusyButton {...props} busy={busy} icon={home} aria-label={t('homeLabel')} onClick={() => void goHome()} testId="home">{t('home')}</BusyButton>;
}
