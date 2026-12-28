import { IonContent, IonPage } from '@ionic/react';
import { arrowBack } from 'ionicons/icons';
import { BusyButton } from '../../../components/BusyButton';
import { Loader } from '../../../components/Loader';
import { WorldSelect } from '../../../components/WorldSelect/WorldSelect';
import { useWorlds } from './WorldsLogic';

export function WorldsView() {
  const { t, busy, shown, initial, play, back } = useWorlds();
  return (
    <IonPage>
      <IonContent className="jungle">
        <div className="screen worlds">
          <header className="worlds-head"><BusyButton fill="clear" color="light" icon={arrowBack} disabled={busy} onClick={back}>{t('back')}</BusyButton><h1>{t('worlds')}</h1></header>
          {shown ? <WorldSelect initial={initial} busy={busy} action="playLevel" onPlay={(m) => { void play(m); }} /> : <Loader text={t('loading')} />}
        </div>
      </IonContent>
    </IonPage>
  );
}
