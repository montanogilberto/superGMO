import { IonButton, IonContent, IonIcon, IonPage } from '@ionic/react';
import { people, person } from 'ionicons/icons';
import { FullscreenButton } from '../../../components/FullscreenButton';
import { HomeButton } from '../../../components/HomeButton';
import { Loader } from '../../../components/Loader';
import { Opening } from '../../../components/Opening';
import { useMenu } from './MenuLogic';
import { MenuWizard } from './MenuWizard';

export function MenuView() {
  const vm = useMenu();
  const { t } = vm;
  if (vm.opening) return <IonPage><Opening autoStart={vm.opening === 'replay'} onDone={vm.closeOpening} onError={vm.openingFailed} /></IonPage>;
  return (
    <IonPage>
      <IonContent className="jungle">
        {!vm.wizard && !vm.restoring && <HomeButton slot="fixed" className="home-corner" fill="clear" color="light" />}
        {!vm.wizard && <FullscreenButton slot="fixed" />}
        {vm.wizard && !vm.restoring ? <div className="screen"><MenuWizard vm={vm} wizard={vm.wizard} /></div> : <div className="screen menu">
          <header>
            <h1 className="logo"><span>super</span>GMO</h1>
            <p className="muted">{t('tagline')}</p>
          </header>
          {vm.restoring || vm.leavingHome ? <Loader text={t(vm.restoring ? 'reconnectingGame' : 'goingHome')} /> : <nav className="menu-actions">
            <IonButton expand="block" size="large" onClick={() => vm.prepare('online')} data-testid="menu-online"><IonIcon slot="start" icon={people} aria-hidden="true" />{t('online')}</IonButton>
            <IonButton expand="block" size="large" color="light" onClick={() => vm.prepare('solo')} data-testid="menu-solo"><IonIcon slot="start" icon={person} aria-hidden="true" />{t('single')}</IonButton>
            <IonButton expand="block" fill="outline" onClick={() => vm.go('/join')} data-testid="menu-code">{t('haveCode')}</IonButton>
            <div className="btn-row">
              <IonButton fill="outline" onClick={() => vm.go('/how-to-play')}>{t('how')}</IonButton>
              <IonButton fill="outline" onClick={() => vm.go('/options')}>{t('options')}</IonButton>
              <IonButton fill="outline" onClick={vm.watchOpening} data-testid="menu-opening">{t('watchOpening')}</IonButton>
            </div>
          </nav>}
        </div>}
      </IonContent>
    </IonPage>
  );
}
