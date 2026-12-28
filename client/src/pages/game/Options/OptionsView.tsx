import { IonButton, IonContent, IonInput, IonLabel, IonPage, IonRange, IonSegment, IonSegmentButton } from '@ionic/react';
import type { Lang } from '../../../i18n/strings';
import type { Settings } from '../../../utils/settings';
import { useOptions } from './OptionsLogic';

export function OptionsView() {
  const { t, values, update, back } = useOptions();
  return (
    <IonPage>
      <IonContent className="jungle">
        <div className="screen">
          <h1>{t('options')}</h1>
          <section className="panel options">
            <IonInput className="field" fill="outline" label={t('yourName')} labelPlacement="stacked" maxlength={14} value={values.name} onIonInput={(e) => update({ name: e.detail.value ?? '' })} />
            <IonRange label={t('volume')} labelPlacement="stacked" min={0} max={1} step={0.05} value={values.volume} onIonInput={(e) => update({ volume: e.detail.value as number })} />
            <IonRange label={t('music')} labelPlacement="stacked" min={0} max={1} step={0.05} value={values.music} onIonInput={(e) => update({ music: e.detail.value as number })} />
            <IonRange label={t('voiceVolume')} labelPlacement="stacked" min={0} max={1} step={0.05} value={values.voiceVolume} onIonInput={(e) => update({ voiceVolume: e.detail.value as number })} />
            <div>
              <p className="muted">{t('quality')}</p>
              <IonSegment value={values.quality} onIonChange={(e) => update({ quality: e.detail.value as Settings['quality'] })}>
                <IonSegmentButton value="low"><IonLabel>{t('low')}</IonLabel></IonSegmentButton>
                <IonSegmentButton value="medium"><IonLabel>{t('medium')}</IonLabel></IonSegmentButton>
                <IonSegmentButton value="high"><IonLabel>{t('high')}</IonLabel></IonSegmentButton>
              </IonSegment>
            </div>
            <div>
              <p className="muted">{t('language')}</p>
              <IonSegment value={values.lang} onIonChange={(e) => update({ lang: e.detail.value as Lang })}>
                <IonSegmentButton value="es"><IonLabel>Español</IonLabel></IonSegmentButton>
                <IonSegmentButton value="en"><IonLabel>English</IonLabel></IonSegmentButton>
              </IonSegment>
            </div>
          </section>
          <IonButton onClick={back}>{t('back')}</IonButton>
        </div>
      </IonContent>
    </IonPage>
  );
}
