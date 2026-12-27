import { useIonRouter, useIonViewWillEnter } from '@ionic/react';
import { useState } from 'react';
import type { CharacterId, GameMode } from '@sgmo/shared';
import { createRoom } from '../../../api/roomsApi';
import { useT } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { settings, updateSettings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';
import { useNotify } from '../../../utils/useNotify';

export function useMenu() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const [busy, setBusy] = useState<'solo' | 'online' | null>(null);

  const character = useStore(settings).character ?? 'gael';
  const [mode, setMode] = useState<GameMode>('side');
  const [restoring, setRestoring] = useState(session.canRestore);

  // A reload in the middle of a match returns to it. Nothing else can start meanwhile.
  useIonViewWillEnter(() => {
    setRestoring(session.canRestore);
    if (!session.active) void session.restore().finally(() => setRestoring(false));
  });

  const create = async (solo: boolean) => {
    if (busy || restoring) return;
    setBusy(solo ? 'solo' : 'online');
    try { await session.join(await createRoom(settings.get().name, solo, mode, character)); } catch (e) { notify.error(e); } finally { setBusy(null); }
  };
  return { t, busy, restoring, mode, setMode, character, setCharacter: (c: CharacterId) => updateSettings({ character: c }), playSolo: () => create(true), playOnline: () => create(false), go: (path: string) => router.push(path) };
}
export type MenuVM = ReturnType<typeof useMenu>;
