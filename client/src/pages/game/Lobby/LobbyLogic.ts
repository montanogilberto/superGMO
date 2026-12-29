import { useIonRouter, useIonViewDidEnter } from '@ionic/react';
import { CHARACTERS, LOADOUTS, levelUnlocked, type Mission } from '@sgmo/shared';
import { toDataURL } from 'qrcode';
import { useEffect, useState } from 'react';
import { useT, useWorldText } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { campaign } from '../../../utils/progress';
import { updateSettings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';
import { useNotify } from '../../../utils/useNotify';

export function useLobby() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const view = useStore(session.view);
  const invite = useStore(session.invite);
  const connection = useStore(session.connection);
  const [qr, setQr] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [leaving, setLeaving] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const worldText = useWorldText();
  const { progress } = useStore(campaign);
  /** null while training, which is not part of any world. */
  const mission: Mission | null = view && !view.training ? { world: view.world, level: view.level } : null;
  const url = invite?.status === 'open' ? invite.url : null;

  useIonViewDidEnter(() => {
    void import('../../../game/GameEngine').catch(() => undefined); // preload while waiting
    setLeaving(false);
    setChoosing(false);
    void session.restore().then((ok) => { if (!ok) router.push('/', 'root', 'replace'); });
  });
  useEffect(() => {
    setQr(null);
    if (!url) return;
    let current = true;
    void toDataURL(url, { width: 480, margin: 2, errorCorrectionLevel: 'M' }).then((d) => { if (current) setQr(d); });
    return () => { current = false; };
  }, [url]);
  useEffect(() => {
    if (!url) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [url]);

  const players = view?.phase === 'lobby' ? view.players : [];
  const me = players.find((p) => p.me);
  const seconds = invite?.status === 'open' ? Math.max(0, Math.ceil((invite.expiresAt - now) / 1000)) : 0;

  return {
    t, players, me, mate: players.find((p) => !p.me), invite, qr, connection,
    loading: !me, mode: view?.mode ?? 'side', training: view?.training === true, map: view?.map === true, mission, choosing, worldText,
    /** The host may take a teammate further than that player has reached. */
    lockedForMe: mission !== null && !me?.host && !levelUnlocked(progress, mission),
    openWorlds: () => setChoosing(true), closeWorlds: () => setChoosing(false),
    choose: (m: Mission) => { session.send('mission', m); setChoosing(false); },
    expires: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`,
    localOnly: url !== null && ['localhost', '127.0.0.1'].includes(new URL(url).hostname),
    canStart: players.length === 2 && players.every((p) => p.ready && p.connection === 'CONNECTED'),
    online: connection === 'CONNECTED', leaving,
    toggleReady: () => session.send('ready', !me?.ready),
    changeCharacter: () => {
      if (!me) return;
      const next = CHARACTERS[(CHARACTERS.indexOf(me.character) + 1) % CHARACTERS.length]!;
      updateSettings({ character: next });
      session.send('character', next);
    },
    changeWeapon: () => {
      if (!me) return;
      const next = LOADOUTS[(LOADOUTS.indexOf(me.loadout) + 1) % LOADOUTS.length]!;
      updateSettings({ loadout: next });
      session.send('loadout', next);
    },
    start: () => session.send('start'),
    newInvite: () => session.send('invite:new'),
    cancelInvite: () => session.send('invite:cancel'),
    copy: async () => { try { await navigator.clipboard.writeText(url!); notify.say('copied'); } catch { notify.say('copyFailed', 'danger'); } },
    whatsapp: () => { window.open(`https://wa.me/?text=${encodeURIComponent(`${t('shareText')} ${url}`)}`, '_blank', 'noopener'); },
    exit: () => notify.confirm(me?.host ? 'confirmCancel' : 'confirmLeave', () => {
      setLeaving(true);
      if (me?.host) session.send('cancel'); else void session.leave();
    }),
  };
}
export type LobbyVM = ReturnType<typeof useLobby>;
