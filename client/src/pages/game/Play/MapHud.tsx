import { IonIcon } from '@ionic/react';
import { enterOutline, medal } from 'ionicons/icons';
import { BusyButton } from '../../../components/BusyButton';
import { ConnectionBadge } from '../../../components/ConnectionBadge';
import { VoiceMark } from '../../../components/VoiceControl';
import type { PlayVM } from './PlayLogic';
import { Stick } from './Stick';

/** Over the world map: who is here, and the world of the portal I am standing on. */
export function MapHud({ vm }: { vm: PlayVM }) {
  const { t, view } = vm;
  if (!view) return null;
  const world = view.portal;
  const jungle = vm.worldText('jungle');
  const won = world && vm.medals[world];
  return (
    <>
      <header className="map-head">
        <h1>{t('worldMap')}</h1>
        {!world && <p data-testid="map-hint">{t('mapHint')}</p>}
        {!view.solo && <ul>{view.players.map((p) => <li key={p.slot} className={`name-${p.slot}`}><span>{p.name}</span> <VoiceMark p={p} /> <ConnectionBadge value={p.connection} latency={p.latency} /></li>)}</ul>}
      </header>
      <div className="touch"><Stick className="stick" radius={52} onMove={vm.steer} /></div>
      {world && vm.loaded && view.phase === 'playing' && vm.connection === 'CONNECTED' && (
        <section className="world-card" data-testid="world-card" data-world={world}>
          <h2>{world === 'jungle' ? jungle.name : t('level_bootcamp')}</h2>
          <p>{world === 'jungle' ? jungle.tagline : t('level_bootcamp_d')}</p>
          {won ? <p className={`prize prize-${won}`}><IonIcon icon={medal} aria-hidden="true" />{t(`medal_${won}`)}</p> : <p className="muted">{t('notWonYet')}</p>}
          <BusyButton expand="block" size="large" icon={enterOutline} busy={vm.asked === 'enter'} disabled={!view.gathered} onClick={vm.enter} testId="enter-world">{t('enterWorld')}</BusyButton>
          <p className="muted" data-testid="world-note">{view.gathered ? <span className="keys">{t('enterKey')}</span> : t('waitOnPortal')}</p>
        </section>
      )}
    </>
  );
}
