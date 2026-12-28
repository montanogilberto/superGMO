import { IonSpinner } from '@ionic/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { SCENE_SECONDS, type VideoId } from '@sgmo/shared';
import { useT } from '../i18n/useT';
import { settings } from '../utils/settings';
import { BusyButton } from './BusyButton';
import { FullscreenButton } from './FullscreenButton';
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
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [asked, setAsked] = useState(false);
  const waiting = asked || mine;
  const done = useCallback(() => { setAsked(true); onDone(); }, [onDone]);

  /** After a reconnection it goes on from where it was. */
  const [from] = useState(() => Math.max(0, SCENE_SECONDS[scene] - left));
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.volume = settings.get().volume;
    v.currentTime = from;
    const play = () => {
      if (v.ended || document.visibilityState !== 'visible') return;
      // After reloading the page, browsers refuse sound until the player touches it: the subtitles still tell the story.
      v.play().catch((e: DOMException) => { if (e.name === 'NotAllowedError' && !v.muted) { v.muted = true; void v.play().catch(() => undefined); } });
    };
    play();
    const unmute = () => { v.muted = false; };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(); };
    document.addEventListener('visibilitychange', play); // phones pause it in the background
    window.addEventListener('pointerdown', unmute);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('visibilitychange', play); window.removeEventListener('pointerdown', unmute); window.removeEventListener('keydown', onKey); };
  }, [from, done]);

  return (
    <section className="opening stage-video" aria-label={t('stageVideo')} data-testid="stage-video" data-scene={scene}>
      <video ref={video} src={VIDEOS[`../assets/story/${scene}.mp4`]} preload="auto" playsInline
        onPlaying={() => setPlaying(true)} onWaiting={() => setPlaying(false)} onEnded={done} onError={done} />
      <FullscreenButton />
      <div className="stage-video-skip">
        {players > 1 && (waiting || votes > 0) && <span role="status" data-testid="skip-votes">{t(waiting ? 'skipWait' : 'skipAsked')} {votes}/{players}</span>}
        <BusyButton size="small" fill="outline" busy={waiting} onClick={done} testId="stage-video-skip">{t('skipOpening')}</BusyButton>
      </div>
      {!playing && !waiting && <div className="opening-loading" role="status"><IonSpinner name="crescent" color="primary" /><p>{t('loading')}</p></div>}
      <p className="opening-rotate">{t('rotate')}</p>
    </section>
  );
}
