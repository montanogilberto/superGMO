import { useEffect, useState } from 'react';
import { CHARACTERS, STORY, storyLine, type TextSceneId } from '@sgmo/shared';
import { ROSTER } from '../../game/roster';
import { useT } from '../../i18n/useT';
import { settings } from '../../utils/settings';
import { useStore } from '../../utils/store';
import { BusyButton } from '../BusyButton';
import { SoundButton } from '../SoundButton';
import { Speech } from './Speech';
import { artFor } from './storyArt';
import { useSpokenLine } from './useSpokenLine';
import './Story.css';

interface Props { scene: TextSceneId; line: number; /** Players who asked to skip, and how many there are. */ votes: number; players: number; mine: boolean; onSkip: () => void }

/** The server decides the scene and the line, so both players read together. */
export function Cutscene({ scene, line, votes, players, mine, onSkip }: Props) {
  const t = useT();
  const { lang } = useStore(settings);
  const [asked, setAsked] = useState(false);
  useEffect(() => setAsked(false), [scene]);
  const { title, lines } = STORY[lang].scenes[scene];
  const raw = lines[line];
  const art = artFor(scene, line);
  const part = scene.split('-')[1] ?? scene;
  /** Boss scenes and endings are told over the battlefield. */
  const overGame = part === 'boss' || part === 'end';
  const waiting = asked || mine;
  const silent = useSpokenLine(scene, line, !waiting);
  return (
    <section className={`cutscene part-${part}${art ? ' has-art' : ''}`} aria-label={title} data-testid="cutscene" data-scene={scene}>
      {!art && !overGame && <div className="sky" aria-hidden="true" />}
      {art && (art.video
        ? <video key={art.url} src={art.url} autoPlay muted loop playsInline aria-hidden="true" />
        : <img key={art.url} className="art" src={art.url} alt="" />)}
      {silent && !waiting && <SoundButton />}
      <h1 key={scene}>{title}</h1>
      {!art && scene === 'team' && <div className="squad" aria-hidden="true">{CHARACTERS.map((c) => <img key={c} src={ROSTER[c].portrait} alt="" />)}</div>}
      <div className="caption">
        <div aria-live="polite">{raw && <Speech key={`${scene}-${line}`} line={storyLine(raw)} />}</div>
        <div className="skip">
          {players > 1 && <span role="status" data-testid="skip-votes">{waiting ? t('skipWait') : votes > 0 ? t('skipAsked') : ''} {votes}/{players}</span>}
          <BusyButton size="small" fill="outline" busy={waiting} disabled={waiting} testId="skip" onClick={() => { setAsked(true); onSkip(); }}>{t('skip')}</BusyButton>
        </div>
      </div>
    </section>
  );
}
