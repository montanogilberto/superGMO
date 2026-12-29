import { IonButton, IonIcon } from '@ionic/react';
import { volumeMute } from 'ionicons/icons';
import { useT } from '../i18n/useT';
import './SoundButton.css';

/** Shown while the browser keeps a scene silent. Any tap on the page turns the sound on, so it needs no handler. */
export function SoundButton() {
  const t = useT();
  return <IonButton className="sound-button" size="small" data-testid="sound-on"><IonIcon slot="start" icon={volumeMute} aria-hidden="true" />{t('soundOn')}</IonButton>;
}
