import { useIonRouter, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { useCallback, useState } from 'react';
import type { CharacterId, GameMode, LevelId } from '@sgmo/shared';
import { createRoom } from '../../../api/roomsApi';
import { useT } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { markOpeningSeen, openingSeen } from '../../../utils/openingSeen';
import { settings, updateSettings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';
import { useNotify } from '../../../utils/useNotify';

/** A guest who opens an invitation goes straight to the game: no cinematic for them, not even when they reach the menu later. */
const openedOnMenu = window.location.pathname === '/';

export function useMenu() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const [busy, setBusy] = useState<'solo' | 'online' | null>(null);

  const character = useStore(settings).character ?? 'gael';
  const [mode, setMode] = useState<GameMode>('side');
  const [level, setLevel] = useState<LevelId>('jungle');
  const [restoring, setRestoring] = useState(session.canRestore);

  /** 'first' waits for a tap; 'replay' was asked for from the menu. A match to return to goes first. */
  const [opening, setOpening] = useState<'first' | 'replay' | null>(() => (openedOnMenu && !session.canRestore && !openingSeen() ? 'first' : null));
  const closeOpening = useCallback(() => { markOpeningSeen(); setOpening(null); }, []);
  useIonViewWillLeave(() => setOpening(null));

  // A reload in the middle of a match returns to it. Nothing else can start meanwhile.
  useIonViewWillEnter(() => {
    setRestoring(session.canRestore);
    if (!session.active) void session.restore().finally(() => setRestoring(false));
  });

  const create = async (solo: boolean) => {
    if (busy || restoring) return;
    setBusy(solo ? 'solo' : 'online');
    try { await session.join(await createRoom(settings.get().name, solo, mode, level, character)); } catch (e) { notify.error(e); } finally { setBusy(null); }
  };
  return { t, opening, closeOpening, openingFailed: () => { setOpening(null); notify.say('openingFailed', 'danger'); }, watchOpening: () => setOpening('replay'), busy, restoring, mode, setMode, level, setLevel, character, setCharacter: (c: CharacterId) => updateSettings({ character: c }), playSolo: () => create(true), playOnline: () => create(false), go: (path: string) => router.push(path) };
}
export type MenuVM = ReturnType<typeof useMenu>;
