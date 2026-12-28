import { useIonRouter, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Fx } from '@sgmo/shared';
import type { GameEngine } from '../../../game/GameEngine';
import { useT } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { settings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';
import { recordTraining } from '../../../utils/trainingRecord';
import { useNotify } from '../../../utils/useNotify';

export interface Bonus { id: number; key: Extract<Fx, { t: 'bonus' }>['key']; points: number }
let bonusId = 0;
/** The mark on the crosshair; a new `id` restarts its animation. */
export interface HitMark { id: number; head: boolean; kill: boolean }
let hitId = 0;

export function usePlay() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const view = useStore(session.view);
  const connection = useStore(session.connection);
  const stage = useRef<HTMLDivElement>(null);
  const engine = useRef<GameEngine | null>(null);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [hit, setHit] = useState<HitMark | null>(null);
  /** Third-person mode: the mouse is captured. */
  const [captured, setCaptured] = useState(false);

  useIonViewDidEnter(() => {
    setVisible(true);
    setLeaving(false);
    void session.restore().then((ok) => { if (!ok) router.push('/', 'root', 'replace'); });
  });
  useIonViewWillLeave(() => setVisible(false));

  // Ionic keeps pages mounted: the engine (GPU, loop, listeners) lives only while the page is on screen.
  const hasState = view !== null;
  useEffect(() => {
    if (!visible || !hasState || !stage.current) return;
    const host = stage.current;
    let cancelled = false;
    let stop = () => { cancelled = true; };
    // The 3D engine is most of the download, so the menu and the invitation page don't wait for it.
    void import('../../../game/GameEngine').then(async ({ GameEngine }) => {
      await GameEngine.load(settings.get().quality);
      if (cancelled) return;
      const game = new GameEngine(host, {
        get state() { return session.state; }, get sessionId() { return session.sessionId; },
        online: () => session.connection.get() === 'CONNECTED', sendInput: (i) => session.sendInput(i),
      }, settings.get().quality);
      engine.current = game;
      game.input.onCapture = setCaptured;
      game.onHit = (h) => setHit({ id: ++hitId, ...h });
      void game.ready.then(() => {
        if (cancelled) return;
        setLoaded(true);
        if (new URLSearchParams(location.search).has('debug') || localStorage.getItem('sgmo.debug')) Object.assign(window, { sgmo: () => game.debug(), sgmoEngine: game });
      });
      session.onState = (s) => game.onState(s);
      session.onFx = (events) => {
        game.onFx(events);
        for (const e of events) {
          if (e.t !== 'bonus') continue;
          const b: Bonus = { id: ++bonusId, key: e.key, points: e.points };
          setBonuses((l) => [...l.slice(-3), b]);
          setTimeout(() => setBonuses((l) => l.filter((x) => x.id !== b.id)), 2200);
        }
      };
      let closePanel = () => {};
      if (new URLSearchParams(location.search).has('debug')) void import('../../../game/debugPanel').then((m) => { if (!cancelled) closePanel = m.openDebugPanel(game); });
      stop = () => { cancelled = true; closePanel(); session.onState = null; session.onFx = null; engine.current = null; setLoaded(false); setCaptured(false); setHit(null); game.dispose(); };
    }).catch((e: unknown) => { console.error('[game] could not start', e); setFailed(true); });
    return () => stop();
  }, [visible, hasState]);

  const [best, setBest] = useState<number | null>(null);
  const finished = view?.level === 'bootcamp' && view.phase === 'victory' ? view.seconds : null;
  useEffect(() => { setBest(finished === null ? null : recordTraining(finished)); }, [finished]);

  const press = useCallback((key: 'jump' | 'crouch' | 'fire' | 'reload' | 'grenade' | 'ride', down: boolean) => engine.current?.input.press(key, down), []);
  const toggleProne = useCallback(() => engine.current?.input.toggleProne(), []);
  const steer = useCallback((mx: number, mz: number, sprint: boolean) => { const touch = engine.current?.input.touch; if (touch) { touch.mx = mx; touch.mz = mz; touch.sprint = sprint; } }, []);
  const drag = useCallback((dx: number, dy: number) => engine.current?.input.drag(dx, dy), []);
  const lookAround = useCallback((lx: number, ly: number) => { const touch = engine.current?.input.touch; if (touch) { touch.lx = lx; touch.ly = ly; } }, []);
  const skip = useCallback(() => session.send('skip'), []);
  const leave = () => { setLeaving(true); void session.leave(); };

  return {
    t, view, connection, visible, stage, failed, loaded, bonuses, leaving, press, toggleProne, steer, lookAround, drag, captured, hit, best, training: view?.level === 'bootcamp', shoulder: view?.mode === 'shoulder',
    me: view?.players.find((p) => p.me), mate: view?.players.find((p) => !p.me),
    skip, again: () => session.send('rematch'), leave, askLeave: () => notify.confirm('confirmLeave', leave),
  };
}
export type PlayVM = ReturnType<typeof usePlay>;
