import { IonButton, IonContent, IonIcon, IonImg, IonPage, IonSpinner } from '@ionic/react';
import { arrowBack, checkmarkCircle, copyOutline, ellipseOutline, logoWhatsapp, play, refresh } from 'ionicons/icons';
import { BusyButton } from '../../../components/BusyButton';
import { ConnectionBadge } from '../../../components/ConnectionBadge';
import { Loader } from '../../../components/Loader';
import { VoiceControl, VoiceMark } from '../../../components/VoiceControl';
import { ROSTER } from '../../../game/roster';
import { useLobby, type LobbyVM } from './LobbyLogic';

function Seat({ vm, slot }: { vm: LobbyVM; slot: 0 | 1 }) {
  const { t } = vm;
  const p = vm.players.find((x) => x.slot === slot);
  const character = p && ROSTER[p.character];
  return (
    <article className={`seat seat-${slot}${p ? '' : ' seat-empty'}`} data-testid={`seat-${slot}`}>
      <div className="avatar" aria-hidden="true">{character && <img src={character.portrait} alt="" />}</div>
      <div className="seat-info">
        <h2>{p ? p.name : `${t('player')} ${slot + 1}`}{p?.me && <small> ({t('you')})</small>}{p && <> <VoiceMark p={p} /></>}</h2>
        {character && <p className="seat-character">{character.name}{p.me && <IonButton fill="clear" size="small" disabled={!vm.online || p.ready} onClick={vm.changeCharacter} data-testid="character-change">{t('changeCharacter')}</IonButton>}</p>}
        {p && <p className="seat-character" data-testid={`loadout-${slot}`}>{t(`weapon_${p.loadout}`)}{p.me && <IonButton fill="clear" size="small" disabled={!vm.online || p.ready} onClick={vm.changeWeapon} aria-label={t('changeWeapon')} data-testid="weapon-change">{t('changeCharacter')}</IonButton>}</p>}
        {p ? <ConnectionBadge value={p.connection} latency={p.latency} /> : <span className="seat-wait"><IonSpinner name="dots" /> {t('waiting')}</span>}
      </div>
      {p && <div className={`seat-ready${p.ready ? ' is-ready' : ''}`} data-ready={p.ready}><span>{p.host ? t('host') : t('guest')}</span><strong><IonIcon icon={p.ready ? checkmarkCircle : ellipseOutline} aria-hidden="true" /> {p.ready ? t('ready') : t('notReady')}</strong></div>}
    </article>
  );
}

function Invitation({ vm }: { vm: LobbyVM }) {
  const { t, invite } = vm;
  if (!invite) return <section className="panel invite"><Loader text={t('loading')} /></section>;
  if (invite.status !== 'open') {
    return (
      <section className="panel invite" data-testid="invite-closed">
        <p>{t(invite.status === 'expired' ? 'expired' : 'cancelled')}</p>
        <BusyButton icon={refresh} disabled={!vm.online} onClick={vm.newInvite} testId="invite-new">{t('newInvite')}</BusyButton>
      </section>
    );
  }
  return (
    <section className="panel invite">
      <div className="qr">{vm.qr ? <IonImg src={vm.qr} alt={t('scan')} data-testid="qr" /> : <IonSpinner name="crescent" />}</div>
      <div className="invite-info">
        <p className="muted">{t('code')}</p>
        <p className="code" data-testid="invite-code">{invite.code}</p>
        <p className="muted">{t('expiresIn')} <span className="num">{vm.expires}</span></p>
      </div>
      {vm.localOnly && <p className="local-note">{t('localhost')}</p>}
      <div className="btn-row">
        <BusyButton fill="outline" icon={copyOutline} onClick={vm.copy} testId="copy">{t('copy')}</BusyButton>
        <BusyButton color="success" icon={logoWhatsapp} onClick={vm.whatsapp}>{t('whatsapp')}</BusyButton>
      </div>
      <IonButton fill="clear" size="small" color="light" disabled={!vm.online} onClick={vm.cancelInvite} data-testid="invite-cancel">{t('cancelInvite')}</IonButton>
    </section>
  );
}

export function LobbyView() {
  const vm = useLobby();
  const { t, me } = vm;
  return (
    <IonPage>
      <IonContent className="jungle">
        {!me ? <Loader text={t('reconnectingGame')} /> : (
          <div className={`screen lobby${me.host && vm.players.length < 2 ? ' lobby-inviting' : ''}`}>
            <header className="lobby-head">
              <BusyButton fill="clear" color="light" icon={arrowBack} busy={vm.leaving} onClick={vm.exit} testId="back">{t('back')}</BusyButton>
              <h1>{t('lobby')}</h1>
            </header>
            {(vm.map || vm.level === 'bootcamp') && <p className="muted hint" data-testid="lobby-level">{t('mission')}: {t(vm.map ? 'worldMap' : 'level_bootcamp')}</p>}
            {vm.mode === 'shoulder' && <p className="muted hint" data-testid="lobby-mode">{t('mode')}: {t('mode_shoulder')}</p>}
            <div className="seats"><Seat vm={vm} slot={0} /><Seat vm={vm} slot={1} /></div>
            {me.host && vm.players.length < 2 && <Invitation vm={vm} />}
            <div className="lobby-actions">
              <VoiceControl mate={vm.mate} disabled={!vm.online} />
              <BusyButton expand="block" size="large" color={me.ready ? 'light' : 'success'} disabled={!vm.online} onClick={vm.toggleReady} testId="ready">{me.ready ? t('notYet') : t('imReady')}</BusyButton>
              {me.host && <BusyButton expand="block" size="large" icon={play} disabled={!vm.canStart || !vm.online} onClick={vm.start} testId="start">{t('start')}</BusyButton>}
              {vm.players.length === 2 && <p className="muted hint">{!vm.canStart ? t('waitReady') : me.host ? '' : t('waitHost')}</p>}
              <BusyButton expand="block" fill="outline" busy={vm.leaving} onClick={vm.exit} testId="cancel">{me.host ? t('cancelSession') : t('leave')}</BusyButton>
            </div>
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}
