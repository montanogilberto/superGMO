import { IonButton, IonContent, IonInput, IonPage } from '@ionic/react';
import { enter } from 'ionicons/icons';
import { BusyButton } from '../../../components/BusyButton';
import { CharacterPicker } from '../../../components/CharacterPicker';
import { WeaponPicker } from '../../../components/WeaponPicker';
import { useJoin } from './JoinLogic';

export function JoinView() {
  const vm = useJoin();
  const { t } = vm;
  return (
    <IonPage>
      <IonContent className="jungle">
        <div className="screen">
          <h1>{vm.invited ? t('joinInvited') : t('joinTitle')}</h1>
          <section className="panel join-form">
            {!vm.invited && (
              <IonInput className="field code-input" fill="outline" label={t('typeCode')} labelPlacement="stacked" value={vm.code} disabled={vm.busy} autocapitalize="characters" spellcheck={false}
                onIonInput={(e) => vm.setCode(e.detail.value ?? '')} data-testid="code-input" />
            )}
            <IonInput className="field" fill="outline" label={t('yourName')} labelPlacement="stacked" maxlength={14} value={vm.name} disabled={vm.busy}
              onIonInput={(e) => vm.setName(e.detail.value ?? '')} data-testid="name-input" />
            <CharacterPicker label={t('chooseCharacter')} value={vm.character} disabled={vm.busy} onChange={vm.setCharacter} />
            <WeaponPicker value={vm.loadout} disabled={vm.busy} onChange={vm.setLoadout} />
            <BusyButton expand="block" size="large" icon={enter} busy={vm.busy} disabled={!vm.canJoin} onClick={vm.join} testId="join">{t('join')}</BusyButton>
          </section>
          <IonButton fill="clear" color="light" disabled={vm.busy} onClick={vm.back}>{t('back')}</IonButton>
        </div>
      </IonContent>
    </IonPage>
  );
}
