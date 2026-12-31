import { IonButton, IonContent, IonPage, useIonRouter } from '@ionic/react';
import type { StringKey } from '../../../i18n/strings';
import { useT } from '../../../i18n/useT';

const ROWS: [StringKey, StringKey][] = [['how_move', 'how_move_d'], ['fire', 'how_fire_d'], ['jump', 'how_jump_d'], ['crouch', 'how_crouch_d'], ['prone', 'how_prone_d'], ['how_ride', 'how_ride_d'], ['climb', 'how_climb_d'], ['how_boss', 'how_boss_d'], ['how_loot', 'how_loot_d'], ['flag', 'how_flag_d'], ['worldMap', 'how_map_d'], ['how_team', 'how_team_d'], ['voice', 'how_voice_d'], ['mode_shoulder', 'how_shoulder_d']];

export function HowToPlayView() {
  const t = useT();
  const router = useIonRouter();
  return (
    <IonPage>
      <IonContent className="jungle">
        <div className="screen">
          <h1>{t('how')}</h1>
          <dl className="panel how">{ROWS.map(([k, d]) => <div key={k}><dt>{t(k)}</dt><dd>{t(d)}</dd></div>)}</dl>
          <IonButton onClick={() => router.push('/', 'back', 'replace')}>{t('back')}</IonButton>
        </div>
      </IonContent>
    </IonPage>
  );
}
