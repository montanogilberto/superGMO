import { useIonRouter, useIonViewDidLeave, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { useCallback, useState } from 'react';
import type { CharacterId, GameMode, LoadoutId } from '@sgmo/shared';
import { createRoom } from '../../../api/roomsApi';
import { useT } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { gameMode } from '../../../utils/gameMode';
import { goingHome } from '../../../utils/home';
import { settings, updateSettings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';
import { useNotify } from '../../../utils/useNotify';

/** A guest who opens an invitation goes straight to the game: no cinematic for them, not even when they reach the menu later. */
const openedOnMenu = window.location.pathname === '/';
/** The automated scripts in e2e/ and tools/ go straight to the menu. */
function isScripted(): boolean {
  try { return localStorage.getItem('sgmo.debug') === '1' && localStorage.getItem('sgmo.opening') === 'seen'; } catch { return false; }
}
/** Every visit starts with the story, but coming back from a match doesn't repeat it. */
let openingPending = openedOnMenu && !isScripted();

/** What is decided before a match, one screen each. */
export const WIZARD_STEPS = ['character', 'weapon', 'mission'] as const;
type Players = 'solo' | 'online';
export type Goal = 'campaign' | 'map' | 'bootcamp';

export function useMenu() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const [busy, setBusy] = useState<Players | null>(null);
  /** null = the main menu. */
  const [wizard, setWizard] = useState<{ players: Players; step: number } | null>(null);

  const { character: chosen, loadout, equipped } = useStore(settings);
  const character = chosen ?? 'gael';
  const mode = useStore(gameMode);
  const leavingHome = useStore(goingHome);
  const [goal, setGoal] = useState<Goal>('campaign');
  const [restoring, setRestoring] = useState(session.canRestore);

  /** 'first' waits for a tap; 'replay' was asked for from the menu. A match to return to goes first. */
  const [opening, setOpening] = useState<'first' | 'replay' | null>(() => (openingPending && !session.canRestore ? 'first' : null));
  const closeOpening = useCallback(() => { openingPending = false; setOpening(null); }, []);
  useIonViewWillLeave(closeOpening);
  useIonViewDidLeave(() => setWizard(null)); // after the transition, so the menu doesn't flash

  // A reload in the middle of a match returns to it. Nothing else can start meanwhile.
  useIonViewWillEnter(() => {
    setRestoring(session.canRestore);
    if (!session.active) void session.restore().finally(() => setRestoring(false));
  });

  /** Alone in the campaign, the level is chosen next; with a teammate, in the lobby. */
  const picksLevel = wizard?.players === 'solo' && goal === 'campaign';
  const play = async () => {
    if (busy || restoring || !wizard) return;
    if (picksLevel) { updateSettings({ character, equipped: true }); router.push('/worlds'); return; }
    setBusy(wizard.players);
    try { await session.join(await createRoom({ name: settings.get().name, solo: wizard.players === 'solo', mode, character, loadout, training: goal === 'bootcamp', map: goal === 'map' })); updateSettings({ character, equipped: true }); } catch (e) { notify.error(e); } finally { setBusy(null); }
  };
  return {
    t, opening, closeOpening, openingFailed: () => { closeOpening(); notify.say('openingFailed', 'danger'); }, watchOpening: () => setOpening('replay'), busy, restoring, leavingHome, mode, setMode: (m: GameMode) => gameMode.set(m), goal, setGoal, picksLevel, character, setCharacter: (c: CharacterId) => updateSettings({ character: c }), loadout, setLoadout: (w: LoadoutId) => updateSettings({ loadout: w }),
    wizard, prepare: (players: Players) => setWizard({ players, step: equipped ? WIZARD_STEPS.indexOf('mission') : 0 }), play,
    nextStep: () => setWizard((w) => w && { ...w, step: Math.min(w.step + 1, WIZARD_STEPS.length - 1) }),
    previousStep: () => setWizard((w) => (w && w.step > 0 ? { ...w, step: w.step - 1 } : null)),
    go: (path: string) => router.push(path),
  };
}
export type MenuVM = ReturnType<typeof useMenu>;
