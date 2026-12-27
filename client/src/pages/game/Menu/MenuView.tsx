import { IonButton, IonContent, IonLabel, IonPage, IonSegment, IonSegmentButton } from '@ionic/react';
import { people, person } from 'ionicons/icons';
import { BusyButton } from '../../../components/BusyButton';
import { CharacterPicker } from '../../../components/CharacterPicker';
import { Loader } from '../../../components/Loader';
import { useMenu } from './MenuLogic';

export function MenuView() {
  const vm = useMenu();
  const { t } = vm;
  return (
    <IonPage>
      <IonContent className="jungle">
        <div className="screen menu">
          <header>
            <h1 className="logo"><span>super</span>GMO</h1>
            <p className="muted">{t('tagline')}</p>
          </header>
          {vm.restoring ? <Loader text={t('reconnectingGame')} /> : <nav className="menu-actions">
            <CharacterPicker label={t('chooseCharacter')} value={vm.character} disabled={vm.busy !== null} onChange={vm.setCharacter} />
            <IonSegment value={vm.mode} disabled={vm.busy !== null} aria-label={t('mode')} onIonChange={(e) => vm.setMode(e.detail.value === 'shoulder' ? 'shoulder' : 'side')}>
              <IonSegmentButton value="side" data-testid="mode-side"><IonLabel>{t('mode_side')}</IonLabel></IonSegmentButton>
              <IonSegmentButton value="shoulder" data-testid="mode-shoulder"><IonLabel>{t('mode_shoulder')}</IonLabel></IonSegmentButton>
            </IonSegment>
            <BusyButton expand="block" size="large" icon={people} busy={vm.busy === 'online'} disabled={vm.busy !== null} onClick={vm.playOnline} testId="menu-online">{t('online')}</BusyButton>
            <BusyButton expand="block" size="large" color="light" icon={person} busy={vm.busy === 'solo'} disabled={vm.busy !== null} onClick={vm.playSolo} testId="menu-solo">{t('single')}</BusyButton>
            <IonButton expand="block" fill="outline" disabled={vm.busy !== null} onClick={() => vm.go('/join')} data-testid="menu-code">{t('haveCode')}</IonButton>
            <div className="btn-row">
              <IonButton fill="outline" onClick={() => vm.go('/how-to-play')}>{t('how')}</IonButton>
              <IonButton fill="outline" onClick={() => vm.go('/options')}>{t('options')}</IonButton>
            </div>
          </nav>}
        </div>
      </IonContent>
    </IonPage>
  );
}
