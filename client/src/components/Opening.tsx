import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { play as playIcon, playSkipForward } from 'ionicons/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import posterUrl from '../assets/story/opening-poster.jpg';
import videoUrl from '../assets/story/opening.mp4';
import { useT } from '../i18n/useT';
import { settings } from '../utils/settings';
import { FullscreenButton } from './FullscreenButton';
import './Opening.css';

interface Props { /** Start at once: the player has just asked for it. */ autoStart: boolean; onDone: () => void; onError: () => void }

/** How long it takes to fade out; matches Opening.css. */
const FADE_MS = 350;

/** The opening cinematic, full screen and with sound. Browsers only allow sound after a tap, so it waits for one. */
export function Opening({ autoStart, onDone, onError }: Props) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [leaving, setLeaving] = useState(false);
  const finish = useCallback(() => setLeaving(true), []);
  useEffect(() => {
    if (!leaving) return;
    video.current?.pause();
    const id = setTimeout(onDone, FADE_MS);
    return () => clearTimeout(id);
  }, [leaving, onDone]);

  const play = () => {
    const v = video.current;
    if (!v) return;
    v.volume = settings.get().volume;
    setState('loading');
    // Refused (no tap yet): the start button comes back. A broken file is reported by onError.
    v.play().catch(() => setState('idle'));
  };

  useEffect(() => { if (autoStart) play(); }, [autoStart]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [finish]);

  return (
    <section className={`opening opening-first${leaving ? ' is-leaving' : ''}`} aria-label={t('opening')} data-testid="opening" data-state={state}>
      {/* A phone pauses the video when the player leaves the browser: the button lets them continue. */}
      <video ref={video} src={videoUrl} poster={posterUrl} preload="metadata" playsInline onClick={() => { if (state === 'idle' && !leaving) play(); }}
        onPlaying={() => setState('playing')} onWaiting={() => setState('loading')} onPause={() => setState('idle')} onEnded={finish} onError={onError} />
      <FullscreenButton />
      <IonButton className="opening-skip" size="small" fill="clear" disabled={leaving} onClick={finish} data-testid="opening-skip">{t('skipOpening')}<IonIcon slot="end" icon={playSkipForward} aria-hidden="true" /></IonButton>
      {state === 'loading' && !leaving && <div className="opening-loading" role="status"><IonSpinner name="crescent" color="primary" /><p>{t('loading')}</p></div>}
      {state === 'idle' && !leaving && <IonButton className="opening-start" size="large" onClick={play} data-testid="opening-start"><IonIcon slot="start" icon={playIcon} aria-hidden="true" />{t('playOpening')}</IonButton>}
      <p className="opening-rotate">{t('rotate')}</p>
    </section>
  );
}
