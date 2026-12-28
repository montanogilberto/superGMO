import { useIonRouter, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { levelUnlocked, nextMission, playedLevel, type Fx } from '@sgmo/shared';
import type { GameEngine } from '../../../game/GameEngine';
import { useT, useWorldText } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { campaign } from '../../../utils/progress';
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
  /** Id of the level on screen. */
  const [loaded, setLoaded] = useState<string | null>(null);
  const [asked, setAsked] = useState<'next' | 'again' | null>(null);
  const reward = useStore(session.reward);
  const { progress } = useStore(campaign);
  const worldText = useWorldText();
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
  // It is built again for every level: each one is another scene, maybe from another world.
  const world = view?.world; const level = view?.level; const phase = view?.phase; const training = view?.training === true;
  const missionId = view ? playedLevel(view)?.id ?? null : null;
  useEffect(() => {
    if (!visible || !world || !level || !stage.current) return;
    const played = playedLevel({ training, world, level });
    if (!played) return;
    // The training camp is in the jungle.
    const stageOf = { world: training ? 'jungle' as const : world, level: played };
    const host = stage.current;
    let cancelled = false;
    let stop = () => { cancelled = true; };
    // The 3D engine is most of the download, so the menu and the invitation page don't wait for it.
    void import('../../../game/GameEngine').then(async ({ GameEngine }) => {
      const module = await GameEngine.load(settings.get().quality, stageOf);
      if (cancelled) return;
      const game = new GameEngine(host, {
        get state() { return session.state; }, get sessionId() { return session.sessionId; },
        online: () => session.connection.get() === 'CONNECTED', sendInput: (i) => session.sendInput(i),
      }, settings.get().quality, stageOf, module);
      engine.current = game;
      game.input.onCapture = setCaptured;
      game.onHit = (h) => setHit({ id: ++hitId, ...h });
      void game.ready.then(() => {
        if (cancelled) return;
        setLoaded(played.id);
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
      stop = () => { cancelled = true; closePanel(); session.onState = null; session.onFx = null; engine.current = null; setLoaded(null); setCaptured(false); setHit(null); game.dispose(); };
    }).catch((e: unknown) => { console.error('[game] could not start', e); setFailed(true); });
    return () => stop();
  }, [visible, world, level, training]);

  // Nobody moves until both screens show the level.
  const ready = loaded !== null && loaded === missionId;
  useEffect(() => { if (loaded && ready && phase === 'loading' && connection === 'CONNECTED') session.send('loaded', loaded); }, [ready, phase, connection, loaded]);
  useEffect(() => { if (phase !== 'victory' && phase !== 'gameover') setAsked(null); }, [phase]);

  const [best, setBest] = useState<number | null>(null);
  const finished = training && view?.phase === 'victory' ? view.seconds : null;
  useEffect(() => { setBest(finished === null ? null : recordTraining(finished)); }, [finished]);

  const press = useCallback((key: 'jump' | 'crouch' | 'fire' | 'reload' | 'grenade' | 'ride', down: boolean) => engine.current?.input.press(key, down), []);
  const toggleProne = useCallback(() => engine.current?.input.toggleProne(), []);
  const steer = useCallback((mx: number, mz: number, sprint: boolean) => { const touch = engine.current?.input.touch; if (touch) { touch.mx = mx; touch.mz = mz; touch.sprint = sprint; } }, []);
  const drag = useCallback((dx: number, dy: number) => engine.current?.input.drag(dx, dy), []);
  const lookAround = useCallback((lx: number, ly: number) => { const touch = engine.current?.input.touch; if (touch) { touch.lx = lx; touch.ly = ly; } }, []);
  const skip = useCallback(() => session.send('skip'), []);
  const leave = () => { setLeaving(true); void session.leave(); };

  const me = view?.players.find((p) => p.me);
  const following = world && level && !training ? nextMission({ world, level }) : null;
  const ask = (what: 'next' | 'again') => { setAsked(what); session.send(what === 'next' ? 'next' : 'rematch'); };
  return {
    t, view, connection, visible, stage, failed, loaded: ready, bonuses, reward, progress, asked, worldText, training, best,
    text: world && !training ? worldText(world) : null,
    /** The level that comes next, when this player may start it. */
    following: following && me?.host && levelUnlocked(progress, following) ? following : null,
    lastLevel: !training && following === null, leaving, press, toggleProne, steer, lookAround, drag, captured, hit, shoulder: view?.mode === 'shoulder',
    me, mate: view?.players.find((p) => !p.me),
    skip, again: () => ask('again'), next: () => ask('next'), leave, askLeave: () => notify.confirm('confirmLeave', leave),
  };
}
export type PlayVM = ReturnType<typeof usePlay>;
