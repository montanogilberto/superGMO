import { IonIcon, IonSpinner } from '@ionic/react';
import { checkmarkCircle, chevronBack, chevronForward, lockClosed, play, skull, star, starOutline } from 'ionicons/icons';
import { rankOf, WORLDS, type Mission } from '@sgmo/shared';
import { BusyButton } from '../BusyButton';
import { PerkList } from '../PerkList';
import { useWorldSelect, type WorldCard } from './WorldSelectLogic';
import './WorldSelect.css';

type VM = ReturnType<typeof useWorldSelect>;

function Difficulty({ value, label }: { value: number; label: string }) {
  return <span className="ws-stars" role="img" aria-label={`${label}: ${value}/5`}>{[1, 2, 3, 4, 5].map((i) => <IonIcon key={i} icon={i <= value ? star : starOutline} aria-hidden="true" />)}</span>;
}
const bossKey = (c: WorldCard) => (c.bossBeaten ? 'boss_beaten' : c.unlocked ? 'boss_waiting' : 'boss_locked') as 'boss_beaten' | 'boss_waiting' | 'boss_locked';

/** Everything about one world in little space. */
function Card({ c, i, vm }: { c: WorldCard; i: number; vm: VM }) {
  const { t } = vm;
  return (
    <button type="button" className={`ws-card${i === vm.index ? ' is-selected' : ''}${c.unlocked ? '' : ' is-locked'}`} aria-pressed={i === vm.index} onClick={() => vm.select(i)}
      data-testid={`world-${c.id}`} data-unlocked={c.unlocked} data-percent={c.percent} data-boss={c.bossBeaten}>
      <span className="ws-preview">
        {c.preview ? <img src={c.preview} alt="" loading="lazy" /> : null}
        {!c.unlocked && <IonIcon className="ws-lock" icon={lockClosed} aria-hidden="true" />}
        <span className="ws-state">{c.unlocked ? `${c.percent}%` : t('locked')}</span>
      </span>
      <strong>{i + 1}. {vm.text(c.id).name}</strong>
      <Difficulty value={c.difficulty} label={t('difficulty')} />
      <span className="ws-bar" aria-label={`${c.cleared}/5`}>{c.levels.map((l) => <i key={l.level} className={l.cleared ? 'done' : ''} />)}</span>
      <span className={`ws-boss${c.bossBeaten ? ' is-beaten' : ''}`}><IonIcon icon={c.bossBeaten ? checkmarkCircle : skull} aria-hidden="true" /> {t(bossKey(c))}</span>
    </button>
  );
}

/** Lets the player choose any of the levels they have reached. */
export function WorldSelect({ initial, busy, action, onPlay }: { initial: Mission; busy: boolean; action: 'playLevel' | 'chooseLevel'; onPlay: (m: Mission) => void }) {
  const vm = useWorldSelect(initial);
  const { t, card } = vm;
  const text = vm.text(card.id);
  return (
    <div className="ws">
      <div className="ws-stage" ref={vm.stage}>
        {vm.scene === 'loading' && <div className="ws-loading" role="status"><IonSpinner name="crescent" color="primary" /><p>{t('loading')}</p></div>}
        {vm.scene === 'none' && card.preview && <img className="ws-flat" src={card.preview} alt={text.name} />}
        <button type="button" className="ws-arrow ws-prev" aria-label={t('prevWorld')} disabled={vm.index === 0} onClick={() => vm.select(vm.index - 1)} data-testid="world-prev"><IonIcon icon={chevronBack} /></button>
        <button type="button" className="ws-arrow ws-next" aria-label={t('nextWorld')} disabled={vm.index === vm.cards.length - 1} onClick={() => vm.select(vm.index + 1)} data-testid="world-next"><IonIcon icon={chevronForward} /></button>
        <p className="ws-rank">{t('rank')} <b>{rankOf(vm.progress.xp)}</b></p>
      </div>
      <section className="ws-detail" aria-live="polite" data-testid="world-detail" data-world={card.id}>
        <header>
          <h2>{text.name}</h2>
          <Difficulty value={card.difficulty} label={t('difficulty')} />
          <span className={`ws-tag${card.unlocked ? '' : ' is-locked'}`}>{!card.unlocked && <IonIcon icon={lockClosed} aria-hidden="true" />}{card.unlocked ? `${card.percent}% ${t('completed')}` : t('locked')}</span>
        </header>
        <p className="muted">{text.tagline}. {text.tip}</p>
        <div className="ws-levels" role="radiogroup" aria-label={t('level')}>
          {card.levels.map((l) => (
            <button key={l.level} type="button" role="radio" aria-checked={l.level === vm.level} disabled={!l.unlocked} className={`${l.cleared ? 'done' : ''}${l.level === vm.level && l.unlocked ? ' now' : ''}`} onClick={() => vm.setLevel(l.level)} data-testid={`level-${l.level}`}>
              {!l.unlocked ? <IonIcon icon={lockClosed} aria-hidden="true" /> : l.level === 5 ? <IonIcon icon={skull} aria-hidden="true" /> : l.level}
              <span>{text.levels[l.level - 1]}</span>
            </button>
          ))}
        </div>
        <p className="ws-facts"><span className={card.bossBeaten ? 'is-beaten' : ''}><IonIcon icon={card.bossBeaten ? checkmarkCircle : skull} aria-hidden="true" /> {card.unlocked ? `${text.boss}: ` : ''}{t(bossKey(card))}</span><span>{t('worldReward')}: <PerkList perks={WORLDS[vm.index]!.reward} /></span></p>
        {card.unlocked
          ? <BusyButton expand="block" size="large" icon={play} busy={busy} disabled={busy || !vm.open} onClick={() => onPlay(vm.mission)} testId="world-play">{t(action)} {vm.level}</BusyButton>
          : <p className="ws-hint" data-testid="world-locked"><IonIcon icon={lockClosed} aria-hidden="true" /> {t('unlockHint')} {vm.previous && vm.text(vm.previous).name}</p>}
      </section>
      <div className="ws-strip" ref={vm.strip}>{vm.cards.map((c, i) => <Card key={c.id} c={c} i={i} vm={vm} />)}</div>
    </div>
  );
}
