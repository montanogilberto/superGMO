import { useIonRouter, useIonViewWillEnter } from '@ionic/react';
import { useState } from 'react';
import { createRoom } from '../../../api/roomsApi';
import { useT } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { settings } from '../../../utils/settings';
import { useNotify } from '../../../utils/useNotify';

export function useMenu() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const [busy, setBusy] = useState<'solo' | 'online' | null>(null);

  // A reload in the middle of a match returns to it.
  useIonViewWillEnter(() => { if (!session.active) void session.restore(); });

  const create = async (solo: boolean) => {
    if (busy) return;
    setBusy(solo ? 'solo' : 'online');
    try { await session.join(await createRoom(settings.get().name, solo)); } catch (e) { notify.error(e); } finally { setBusy(null); }
  };
  return { t, busy, playSolo: () => create(true), playOnline: () => create(false), go: (path: string) => router.push(path) };
}
export type MenuVM = ReturnType<typeof useMenu>;
