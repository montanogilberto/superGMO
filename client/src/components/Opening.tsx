import { IonButton, IonSpinner } from '@ionic/react';
import { useEffect, useRef, useState } from 'react';
import posterUrl from '../assets/story/opening-poster.jpg';
import videoUrl from '../assets/story/opening.mp4';
import { useT } from '../i18n/useT';
import { settings } from '../utils/settings';
import './Opening.css';

interface Props { /** Start at once: the player has just asked for it. */ autoStart: boolean; onDone: () => void; onError: () => void }

/** The opening cinematic, full screen and with sound. Browsers only allow sound after a tap, so it waits for one. */
export function Opening({ autoStart, onDone, onError }: Props) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');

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
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDone]);

  return (
    <section className="opening" aria-label={t('opening')} data-testid="opening" data-state={state}>
      {/* A phone pauses the video when the player leaves the browser: the button lets them continue. */}
      <video ref={video} src={videoUrl} poster={posterUrl} preload="metadata" playsInline
        onPlaying={() => setState('playing')} onWaiting={() => setState('loading')} onPause={() => setState('idle')} onEnded={onDone} onError={onError} />
      <IonButton className="opening-skip" size="small" fill="outline" onClick={onDone} data-testid="opening-skip">{t('skipOpening')}</IonButton>
      {state === 'loading' && <div className="opening-loading" role="status"><IonSpinner name="crescent" color="primary" /><p>{t('loading')}</p></div>}
      {state === 'idle' && <IonButton className="opening-start" size="large" onClick={play} data-testid="opening-start">{t('playOpening')}</IonButton>}
      <p className="opening-rotate">{t('rotate')}</p>
    </section>
  );
}
