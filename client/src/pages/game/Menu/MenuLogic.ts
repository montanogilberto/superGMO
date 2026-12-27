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

  const [restoring, setRestoring] = useState(session.canRestore);

  // A reload in the middle of a match returns to it. Nothing else can start meanwhile.
  useIonViewWillEnter(() => {
    setRestoring(session.canRestore);
    if (!session.active) void session.restore().finally(() => setRestoring(false));
  });

  const create = async (solo: boolean) => {
    if (busy || restoring) return;
    setBusy(solo ? 'solo' : 'online');
    try { await session.join(await createRoom(settings.get().name, solo)); } catch (e) { notify.error(e); } finally { setBusy(null); }
  };
  return { t, busy, restoring, playSolo: () => create(true), playOnline: () => create(false), go: (path: string) => router.push(path) };
}
export type MenuVM = ReturnType<typeof useMenu>;
