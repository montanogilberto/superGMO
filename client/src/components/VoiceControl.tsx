import { IonButton, IonIcon, IonSpinner } from '@ionic/react';
import { call, mic, micOff } from 'ionicons/icons';
import { useEffect } from 'react';
import type { StringKey } from '../i18n/strings';
import { useT } from '../i18n/useT';
import { voice } from '../net/Voice';
import type { PlayerView } from '../net/view';
import { useStore } from '../utils/store';
import { useNotify } from '../utils/useNotify';
import { BusyButton } from './BusyButton';
import './VoiceControl.css';

/** Next to a player's name: in the voice chat, muted, or speaking right now. */
export function VoiceMark({ p }: { p: PlayerView }) {
  const t = useT();
  const speaking = useStore(p.me ? voice.meSpeaking : voice.mateSpeaking);
  if (!p.voice) return null;
  const muted = p.voice === 'muted';
  return <IonIcon className={`voice-mark${speaking && !muted ? ' is-speaking' : ''}`} icon={muted ? micOff : mic} role="img" aria-label={t(muted ? 'voiceMuted' : 'voiceIn')} data-testid={`voice-mark-${p.slot}`} data-voice={p.voice} />;
}

/** Turns voice on, mutes, and hangs up. `compact` is the version for the game screen, where the V key does the same. */
export function VoiceControl({ mate, compact = false, active = true, disabled = false }: { mate: PlayerView | undefined; compact?: boolean; active?: boolean; disabled?: boolean }) {
  const t = useT();
  const notify = useNotify();
  const status = useStore(voice.status);
  const muted = useStore(voice.muted);
  const failed = useStore(voice.failed);
  const off = status === 'off' || status === 'asking';
  const usable = !disabled && (!off || (mate !== undefined && mate.connection !== 'DISCONNECTED'));

  const press = async () => {
    if (!off) { voice.toggleMute(); return; }
    const problem = await voice.join();
    if (problem) notify.say(problem, 'danger');
  };
  useEffect(() => {
    if (!compact || !active || !usable) return;
    const onKey = (e: KeyboardEvent) => { if (e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLInputElement)) void press(); };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  // With nobody to talk to there is nothing to offer, but an open microphone always has its button.
  if (off && (!mate || mate.connection === 'DISCONNECTED')) return null;
  const label = t(off ? 'voiceJoin' : muted ? 'voiceUnmute' : 'voiceMute');
  const hint: StringKey | null = off ? (mate?.voice ? 'voiceMateIn' : compact ? null : 'voiceHint')
    : status === 'waiting' ? 'voiceWaiting' : status === 'connecting' ? (failed ? 'voiceRetrying' : 'voiceConnecting') : compact ? null : 'voiceOn';
  const icon = off || muted ? micOff : mic;
  return (
    // Focus stays in the game: otherwise Space would press this button again instead of jumping.
    <div className={`voice${compact ? ' voice-compact' : ''}`} data-testid="voice" data-status={status} onMouseDown={compact ? (e) => e.preventDefault() : undefined}>
      {compact
        ? <IonButton className="voice-main" fill="clear" color={off ? 'light' : muted ? 'warning' : 'success'} disabled={!usable || status === 'asking'} aria-busy={status === 'asking'} aria-label={label} title={`${label} (V)`} onClick={() => void press()} data-testid="voice-toggle">
          {status === 'asking' ? <IonSpinner slot="icon-only" name="crescent" /> : <IonIcon slot="icon-only" icon={icon} />}
        </IonButton>
        : <BusyButton fill={off ? 'outline' : 'solid'} color={off ? undefined : muted ? 'warning' : 'success'} icon={icon} busy={status === 'asking'} disabled={!usable} onClick={() => void press()} testId="voice-toggle">{label}</BusyButton>}
      {!off && <IonButton className="voice-end" fill="clear" color="danger" aria-label={t('voiceLeave')} title={t('voiceLeave')} onClick={() => voice.leave()} data-testid="voice-leave"><IonIcon slot="icon-only" icon={call} /></IonButton>}
      {hint && <span className="voice-hint" role="status">{status === 'connecting' && <IonSpinner name="dots" />}{t(hint)}</span>}
    </div>
  );
}
