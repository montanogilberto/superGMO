import { IonButton, IonIcon } from '@ionic/react';
import { contract, expand } from 'ionicons/icons';
import { useEffect } from 'react';
import { useT } from '../i18n/useT';
import { canFullscreen, fullscreen, toggleFullscreen, watchFullscreen } from '../utils/fullscreen';
import { useStore } from '../utils/store';
import { useNotify } from '../utils/useNotify';
import './FullscreenButton.css';

function useToggle(): () => void {
  const notify = useNotify();
  return () => { toggleFullscreen().catch(() => notify.say('fullscreenFailed', 'danger')); };
}

/** Opens and closes full screen. Not shown where the browser doesn't offer it. */
export function FullscreenButton({ className = '', slot }: { className?: string; slot?: string }) {
  const t = useT();
  const on = useStore(fullscreen);
  const toggle = useToggle();
  if (!canFullscreen()) return null;
  const label = t(on ? 'fullscreenClose' : 'fullscreenOpen');
  return (
    // Focus stays in the game: otherwise Space would press this button again instead of jumping.
    <IonButton slot={slot} className={`fullscreen ${className}`} fill="clear" color="light" aria-label={label} title={`${label} (F)`} onMouseDown={(e) => e.preventDefault()} onClick={toggle} data-testid="fullscreen" data-on={String(on)}>
      <IonIcon slot="icon-only" icon={on ? contract : expand} />
    </IonButton>
  );
}

/** Once for the whole app: the F key, which also works while the game holds the mouse, and turning the phone. */
export function FullscreenKeeper() {
  const toggle = useToggle();
  useEffect(() => watchFullscreen(), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) toggle(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });
  return null;
}
