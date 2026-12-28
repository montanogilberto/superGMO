import { useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from '@ionic/react';
import { frontier, type Mission } from '@sgmo/shared';
import { useState } from 'react';
import { createRoom } from '../../../api/roomsApi';
import { useT } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { gameMode } from '../../../utils/gameMode';
import { campaign } from '../../../utils/progress';
import { settings } from '../../../utils/settings';
import { useNotify } from '../../../utils/useNotify';

export function useWorlds() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const [busy, setBusy] = useState(false);
  // Ionic keeps pages mounted: the 3D view exists only while the page is on screen.
  const [shown, setShown] = useState(false);
  useIonViewDidEnter(() => { void import('../../../game/GameEngine').catch(() => undefined); setShown(true); });
  useIonViewDidLeave(() => setShown(false));

  const play = async (mission: Mission) => {
    if (busy) return;
    setBusy(true);
    const { name, character, loadout } = settings.get();
    try { await session.join(await createRoom({ name, solo: true, mode: gameMode.get(), character: character ?? 'gael', loadout, mission })); } catch (e) { notify.error(e); } finally { setBusy(false); }
  };
  return { t, busy, shown, initial: frontier(campaign.get().progress), play, back: () => router.push('/', 'back', 'replace') };
}
