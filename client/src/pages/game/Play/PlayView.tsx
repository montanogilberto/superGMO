import { IonButton, IonContent, IonIcon, IonPage, IonSpinner } from '@ionic/react';
import { exitOutline, heart, mapOutline, medal } from 'ionicons/icons';
import { LEVELS_PER_WORLD, PLAYER, WORLDS, isVideo, medalOf, rankOf, worldIndex } from '@sgmo/shared';
import { BusyButton } from '../../../components/BusyButton';
import { ConnectionBadge } from '../../../components/ConnectionBadge';
import { FullscreenButton } from '../../../components/FullscreenButton';
import { HomeButton } from '../../../components/HomeButton';
import { Cutscene } from '../../../components/Story/Cutscene';
import { Radio } from '../../../components/Story/Radio';
import { Loader } from '../../../components/Loader';
import { StageVideo } from '../../../components/StageVideo';
import { VoiceControl, VoiceMark } from '../../../components/VoiceControl';
import { PerkList } from '../../../components/PerkList';
import type { StringKey } from '../../../i18n/strings';
import type { PlayerView } from '../../../net/view';
import { clockText } from '../../../utils/trainingRecord';
import { MapHud } from './MapHud';
import { usePlay, type PlayVM } from './PlayLogic';
import { TouchControls } from './TouchControls';

function Bar({ value, className }: { value: number; className: string }) {
  return <div className={`bar ${className}`} role="progressbar" aria-valuenow={Math.round(value * 100)}><svg viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect width={value * 100} height="10" /></svg></div>;
}

function PlayerCard({ p, vm }: { p: PlayerView; vm: PlayVM }) {
  const { t } = vm;
  return (
    <section className={`card card-${p.slot}`} data-testid={`hud-${p.slot}`} data-hp={p.hp} data-lives={p.lives} data-weapon={p.weapon}>
      <div className="card-top"><strong>{p.name} <VoiceMark p={p} /></strong><span className="hearts" aria-label={`${t('lives')}: ${p.lives}`}><IonIcon icon={heart} aria-hidden="true" />{p.lives}</span></div>
      <Bar value={p.hp / PLAYER.maxHp} className={p.hp < 30 ? 'hp low' : 'hp'} />
      {p.mountHp !== null && <div className="mount-life" data-testid={`mount-hp-${p.slot}`} data-hp={p.mountHp}><span>T-Rex</span><Bar value={p.mountHp} className={p.mountHp < 0.3 ? 'mount low' : 'mount'} /></div>}
      <div className="card-bottom"><span>{t(`weapon_${p.weapon}`)} <b data-testid={`ammo-${p.slot}`}>{vm.shoulder && !p.riding && `${p.mag} / `}{p.ammo < 0 ? '∞' : p.ammo}</b>{vm.shoulder && <> · {t('grenades')} <b data-testid={`grenades-${p.slot}`}>{p.grenades}</b></>}{p.meat > 0 && <b data-testid={`meat-${p.slot}`}> · {t('meat')}</b>}</span>{!vm.view!.solo && <ConnectionBadge value={p.connection} latency={p.latency} />}</div>
      {p.buffs.length > 0 && <ul className="buffs" data-testid={`buffs-${p.slot}`}>{p.buffs.map((b) => <li key={b.kind} className={`buff-${b.kind}`} data-testid={`buff-${b.kind}-${p.slot}`}>{t(`buff_${b.kind}`)} <b className="num">{b.left}</b></li>)}</ul>}
    </section>
  );
}

/** Third-person mode: crosshair, reload progress and how to start aiming. */
function Aim({ vm }: { vm: PlayVM }) {
  const { t, view, me } = vm;
  if (!vm.shoulder || !vm.loaded || view?.phase !== 'playing') return null;
  return (
    <>
      {me?.status === 'alive' && <div className="crosshair" data-testid="crosshair" aria-hidden="true"><i /><i /><i /><i /></div>}
      {vm.hit && <div key={vm.hit.id} className={`hit${vm.hit.kill ? ' hit-kill' : vm.hit.head ? ' hit-head' : ''}`} data-testid="hit" data-head={vm.hit.head} aria-hidden="true"><i /><i /><i /><i /></div>}
      {me?.status === 'alive' && me.reload !== null && <div className="reloading" data-testid="reloading"><span>{t('reloading')}</span><Bar value={me.reload} className="mag" /></div>}
      {!vm.captured && <p className="notice aim-hint" data-testid="aim-hint"><b>{t('clickToAim')}</b><br />{t('shoulderKeys')}</p>}
    </>
  );
}

function Notice({ vm }: { vm: PlayVM }) {
  const { t, view, me, mate, connection } = vm;
  if (!view) return null;
  if (connection !== 'CONNECTED') return <div className="notice big" role="alert" data-testid="notice-reconnecting"><IonSpinner name="crescent" /><h2>{t('suspended')}</h2><p>{t('meLost')}</p></div>;
  if (view.phase === 'loading') return vm.loaded ? <div className="notice big" role="status" data-testid="notice-loading"><IonSpinner name="crescent" /><p>{t(view.solo ? 'waitStart' : 'waitMate')}</p></div> : null;
  if (view.phase === 'suspended') return <div className="notice big" role="alert" data-testid="notice-suspended"><h2>{t('suspended')}</h2><p>{t('peerLost')} <b>{view.countdown} s</b></p></div>;
  if (view.phase === 'resuming') return <div className="notice big"><h2>{t('resuming')}</h2><p className="count">{view.countdown}</p></div>;
  // The match is over: nobody is coming back, and nobody is still standing.
  if (view.phase === 'victory' || view.phase === 'gameover') return mate?.connection === 'DISCONNECTED' ? <p className="notice quiet">{t('peerLeft')}</p> : null;
  if (me?.status === 'downed') return <p className="notice">{t('downed')} <b>{me.timer} s</b></p>;
  if (me?.status === 'respawning') return <p className="notice">{t('respawning')} <b>{me.timer} s</b></p>;
  if (me && me.flag > 0 && mate && mate.connection !== 'DISCONNECTED' && mate.status !== 'out' && mate.flag === 0) return <p className="notice quiet" data-testid="flag-wait">{t('flagWait')}</p>;
  if (me?.status === 'out') return <p className="notice">{t('out')}</p>;
  if (mate?.connection === 'DISCONNECTED') return <p className="notice quiet">{t('peerLeft')}</p>;
  if (mate?.status === 'downed') return <p className="notice">{t('rescue')} <b>{mate.timer} s</b></p>;
  if (view.phase === 'playing' && me?.canRide) return <p className="notice quiet ride-hint" data-testid="ride-hint"><b>E</b> {t('ride')}</p>;
  if (view.phase === 'playing' && me?.needsMeat) return <p className="notice quiet" data-testid="meat-hint">{t('needMeat')}</p>;
  return null;
}

function RewardCard({ vm }: { vm: PlayVM }) {
  const { t, reward } = vm;
  if (!reward) return <p className="reward muted"><IonSpinner name="dots" /> {t('saveReward')}</p>;
  return (
    <div className="reward" data-testid="reward">
      <p><b>+{reward.xp.toLocaleString('es-MX')}</b> {t('xp')} <span>{t('rank')} {rankOf(vm.progress.xp)}</span></p>
      {reward.firstClear && <p>{t('firstClear')}</p>}
      {reward.worldReward && <div className="world-reward"><strong>{t('worldReward')}</strong><PerkList perks={reward.worldReward} /></div>}
    </div>
  );
}

function Result({ vm }: { vm: PlayVM }) {
  const { t, view, following, me } = vm;
  if (view?.phase !== 'victory' && view?.phase !== 'gameover') return null;
  const won = view.phase === 'victory';
  const busy = vm.leaving || vm.asked !== null;
  return (
    <div className="result" data-testid={`result-${view.phase}`}>
      <div className="panel">
        <h1>{t(vm.training && won ? 'trainingDone' : view.phase)}</h1>
        {vm.text && <p className="muted">{vm.text.name} {view.level}: {vm.text.levels[view.level - 1]}</p>}
        {vm.best !== null && <p className="final num" data-testid="training-time">{clockText(view.seconds, true)} <small>{t('bestToday')}: {clockText(vm.best, true)}</small></p>}
        <p className="final num">{view.score.toLocaleString('es-MX')} <small>{t('score')}</small></p>
        <ul>{view.players.map((p) => <li key={p.slot} className={`name-${p.slot}`}><span>{p.name}</span><b>{p.kills} {t('kills')}</b>{p.flag > 0 && <p className={`prize prize-${medalOf(p.flag)}`} data-testid={`prize-${p.slot}`}><IonIcon icon={medal} aria-hidden="true" />{t(`medal_${medalOf(p.flag)}`)} <b className="num">+{p.flag.toLocaleString('es-MX')}</b></p>}</li>)}</ul>
        {won && !vm.training && view.level === LEVELS_PER_WORLD && <p className="core" data-testid="core">{t('coreRecovered')}: <b>{worldIndex(view.world) + 1} {t('of')} {WORLDS.length}</b></p>}
        {won && !vm.training && <RewardCard vm={vm} />}
        {won && vm.lastLevel && <p className="hint">{t('campaignDone')}</p>}
        {won && following && <BusyButton expand="block" size="large" busy={vm.asked === 'next'} disabled={busy} onClick={vm.next} testId="next-level">{t('nextLevel')}: {vm.worldText(following.world).name} {following.level}</BusyButton>}
        {won && !view.solo && !me?.host && !vm.training && !vm.lastLevel && <p className="hint muted">{t('waitHostNext')}</p>}
        <BusyButton expand="block" size={won && following ? 'default' : 'large'} fill={won && following ? 'outline' : 'solid'} busy={vm.asked === 'again'} disabled={busy} onClick={vm.again} testId="again">{view.solo ? t('again') : t('toLobby')}</BusyButton>
        <BusyButton expand="block" color="light" icon={mapOutline} busy={vm.asked === 'map'} disabled={busy} onClick={vm.toMap} testId="to-map">{t('worldMap')}</BusyButton>
        <div className="ways-out">
          <BusyButton fill="outline" busy={vm.leavingToMenu} disabled={busy} onClick={vm.leave}>{t('toMenu')}</BusyButton>
          <HomeButton fill="outline" disabled={busy} />
        </div>
      </div>
    </div>
  );
}

/** What to do now, in the words of this world. */
function objective({ t, view, text, training, me }: PlayVM): string {
  if (!view) return '';
  if (view.phase === 'victory') return t('victory');
  if (view.zone >= view.zones) return t(me && me.flag > 0 ? 'flagTaken' : 'takeFlag');
  if (!view.zoneActive || !view.zoneId) return t(training ? 'advance_bootcamp' : 'advance');
  if (text && view.zoneId === 'boss') return text.bossGoal;
  return text && view.zoneId === 'generator' ? text.objective : t(`zone_${view.zoneId}` as StringKey);
}

/** Who wants to skip the scene. */
function votes({ view, me }: PlayVM) {
  const { players } = view!;
  return { votes: players.filter((p) => p.skip).length, players: players.filter((p) => p.connection !== 'DISCONNECTED').length, mine: me?.skip === true };
}

export function PlayView() {
  const vm = usePlay();
  const { t, view } = vm;
  return (
    <IonPage>
      <IonContent scrollY={false} className="play">
        <div className="stage" ref={vm.stage} />
        {!view ? <Loader text={t('reconnectingGame')} /> : !vm.loaded && !vm.failed && <div className="level-loader"><Loader text={vm.text ? `${vm.text.name} ${view.level}: ${vm.text.levels[view.level - 1]}` : t(view.map ? 'worldMap' : 'level_bootcamp')} />{vm.text && <p>{vm.text.tip}</p>}</div>}
        {vm.failed && <p className="notice big">{t('noWebgl')}</p>}
        {view && (
          <div className="hud">
            {view.map ? <MapHud vm={vm} /> : <><header>
              {view.players.map((p) => <PlayerCard key={p.slot} p={p} vm={vm} />)}
              <div className="mission">
                <p className="score num" data-testid="score">{view.score.toLocaleString('es-MX')}</p>
                {vm.training && <p className="num" data-testid="clock">{clockText(view.seconds)}</p>}
                <p data-testid="objective">{objective(vm)}{view.zoneActive && view.zoneId !== 'boss' && view.zoneTotal > 0 && <b className="num"> {view.zoneKills}/{view.zoneTotal}</b>}</p>
                <div className="zones" aria-hidden="true">{Array.from({ length: view.zones }, (_, i) => <i key={i} className={i < view.zone ? 'done' : i === view.zone ? 'now' : ''} />)}</div>
              </div>
            </header>
            {view.bossHp !== null && <div className="boss-bar" data-testid="boss"><span>{vm.text?.boss}</span><Bar value={view.bossHp} className="boss" /><p className={`phase phase-${view.bossPhase}`} data-testid="boss-phase" data-phase={view.bossPhase}>{t(`phase_${view.bossPhase}`)}{view.exposed && <> · {t('weakPoint')}</>}</p></div>}
            <div className="bonuses" aria-live="polite">{vm.bonuses.map((b) => <p key={b.id}>{t(b.text)}{b.points !== null && <> <b>+{b.points}</b></>}</p>)}</div>
            {/* Before the other buttons: its zones must not cover them. */}
            <TouchControls vm={vm} />
            <Aim vm={vm} />
            <Radio view={view} /></>}
            <Notice vm={vm} />
            <IonButton className={vm.view?.players[0]?.mountHp != null ? 'exit exit-low' : 'exit'} fill="clear" color="light" aria-label={t('leave')} aria-busy={vm.leaving} disabled={vm.leaving} onClick={vm.askLeave}>{vm.leaving ? <IonSpinner name="crescent" /> : <IonIcon slot="icon-only" icon={exitOutline} />}</IonButton>
            <FullscreenButton className={view.players[1]?.mountHp != null ? 'fullscreen-low' : ''} />
            <p className="rotate">{t('rotate')}</p>
            <Result vm={vm} />
            {!view.solo && <VoiceControl mate={vm.mate} compact active={vm.visible} disabled={vm.connection !== 'CONNECTED'} />}
          </div>
        )}
        {view?.scene && vm.connection === 'CONNECTED' && (isVideo(view.scene)
          ? <StageVideo key={view.scene} scene={view.scene} left={view.countdown} {...votes(vm)} onDone={vm.skip} />
          : <Cutscene scene={view.scene} line={view.line} {...votes(vm)} onSkip={vm.skip} />
        )}
      </IonContent>
    </IonPage>
  );
}
