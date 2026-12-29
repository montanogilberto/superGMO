import { IonSpinner } from '@ionic/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SCENE_SECONDS, type VideoId } from '@sgmo/shared';
import { useT } from '../i18n/useT';
import { settings } from '../utils/settings';
import { onGesture, refused, storyVideo } from '../utils/storyMedia';
import { BusyButton } from './BusyButton';
import { FullscreenButton } from './FullscreenButton';
import { SoundButton } from './SoundButton';
import './Opening.css';
import './StageVideo.css';

const VIDEOS = import.meta.glob<string>('../assets/story/*.mp4', { eager: true, query: '?url', import: 'default' });

interface Props {
  scene: VideoId;
  /** Seconds until the server goes on without waiting. */
  left: number;
  /** Players who have finished or want to skip, and how many there are. */
  votes: number; players: number; mine: boolean;
  /** I have finished, or want to skip. */
  onDone: () => void;
}

/** The video before a stage. The server holds the match until both players are done with it. Use a `key` per scene. */
export function StageVideo({ scene, left, votes, players, mine, onDone }: Props) {
  const t = useT();
  const frame = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  /** The browser refuses sound until the player touches the page. */
  const [silent, setSilent] = useState(false);
  const [asked, setAsked] = useState(false);
  const waiting = asked || mine;
  const done = useCallback(() => { setAsked(true); onDone(); }, [onDone]);

  /** After a reconnection it goes on from where it was. */
  const [from] = useState(() => Math.max(0, SCENE_SECONDS[scene] - left));
  useEffect(() => {
    const v = storyVideo;
    const events = new AbortController();
    const { signal } = events;
    v.addEventListener('playing', () => setPlaying(true), { signal });
    v.addEventListener('waiting', () => setPlaying(false), { signal });
    v.addEventListener('ended', done, { signal });
    v.addEventListener('error', done, { signal });
    v.muted = false;
    v.volume = settings.get().volume;
    v.src = VIDEOS[`../assets/story/${scene}.mp4`]!;
    v.currentTime = from;
    frame.current?.append(v);
    const play = () => {
      if (v.ended || document.visibilityState !== 'visible') return;
      // Refused after reloading the page: the subtitles tell the story until the player touches it.
      v.play().catch((e: unknown) => {
        if (signal.aborted || v.muted || !refused(e)) return;
        v.muted = true;
        setSilent(true);
        void v.play().catch(() => undefined);
      });
    };
    play();
    const stopListening = onGesture(() => { if (v.muted) { v.muted = false; setSilent(false); play(); } });
    document.addEventListener('visibilitychange', play, { signal }); // phones pause it in the background
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(); }, { signal });
    return () => { events.abort(); stopListening(); v.pause(); v.remove(); v.removeAttribute('src'); };
  }, [scene, from, done]);

  return (
    <section className="opening stage-video" aria-label={t('stageVideo')} data-testid="stage-video" data-scene={scene}>
      <div ref={frame} />
      <FullscreenButton />
      {silent && !waiting && <SoundButton />}
      <div className="stage-video-skip">
        {players > 1 && (waiting || votes > 0) && <span role="status" data-testid="skip-votes">{t(waiting ? 'skipWait' : 'skipAsked')} {votes}/{players}</span>}
        <BusyButton size="small" fill="outline" busy={waiting} onClick={done} testId="stage-video-skip">{t('skipOpening')}</BusyButton>
      </div>
      {!playing && !waiting && <div className="opening-loading" role="status"><IonSpinner name="crescent" color="primary" /><p>{t('loading')}</p></div>}
      <p className="opening-rotate">{t('rotate')}</p>
    </section>
  );
}
