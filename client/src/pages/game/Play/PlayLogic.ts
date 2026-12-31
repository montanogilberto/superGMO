import { useIonRouter, useIonViewDidEnter, useIonViewWillLeave } from '@ionic/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isBuff, levelUnlocked, nextMission, placeOf, playedLevel, type Fx } from '@sgmo/shared';
import type { StringKey } from '../../../i18n/strings';
import type { GameEngine, Link } from '../../../game/GameEngine';
import type { MapEngine } from '../../../game/MapEngine';
import { useT, useWorldText } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { goHome, goingHome } from '../../../utils/home';
import { campaign } from '../../../utils/progress';
import { settings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';
import { recordTraining } from '../../../utils/trainingRecord';
import { useNotify } from '../../../utils/useNotify';
import { recordFlag, worldMedals } from '../../../utils/worldRecord';

/** A line that floats up: points won, something picked up or a new phase of the boss. */
export interface Bonus { id: number; text: StringKey; points: number | null }
let bonusId = 0;
/** What to tell this player about an event, if anything. Medkits, meat and the usual weapons speak for themselves. */
function news(e: Fx, slot: number | undefined): Omit<Bonus, 'id'> | null {
  if (e.t === 'bonus') return { text: `bonus_${e.key}`, points: e.points };
  if (e.t === 'phase') return { text: `phase_${e.phase}`, points: null };
  if (e.t !== 'pickup' || e.slot !== slot) return null;
  if (isBuff(e.kind) || e.kind === 'heal') return { text: `got_${e.kind}`, points: null };
  return e.kind === 'plasma' || e.kind === 'rail' || e.kind === 'storm' || e.kind === 'omega' ? { text: `got_${e.kind}`, points: null } : null;
}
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
  const engine = useRef<GameEngine | MapEngine | null>(null);
  const [visible, setVisible] = useState(false);
  /** Id of the level on screen, or 'map'. */
  const [loaded, setLoaded] = useState<string | null>(null);
  const [asked, setAsked] = useState<'next' | 'again' | 'map' | 'enter' | null>(null);
  const reward = useStore(session.reward);
  const { progress } = useStore(campaign);
  const worldText = useWorldText();
  const [failed, setFailed] = useState(false);
  const [bonuses, setBonuses] = useState<Bonus[]>([]);
  const [leavingToMenu, setLeaving] = useState(false);
  const leavingHome = useStore(goingHome);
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
  const map = view?.map === true;
  const missionId = !view ? null : map ? 'map' : playedLevel(view)?.id ?? null;
  // Back in the lobby of a match that starts on the map, nothing new is loaded: the page is on its way out.
  const leavingToLobby = map && phase === 'lobby';
  useEffect(() => {
    if (!visible || !world || !level || !missionId || leavingToLobby || !stage.current) return;
    const played = playedLevel({ training, world, level });
    if (!played) return;
    // The training camp is in the jungle.
    const stageOf = { world: training ? 'jungle' as const : world, level: played };
    const host = stage.current;
    let cancelled = false;
    let stop = () => { cancelled = true; };
    // The 3D engine is most of the download, so the menu and the invitation page don't wait for it.
    const { quality } = settings.get();
    const link: Link = {
      get state() { return session.state; }, get sessionId() { return session.sessionId; },
      online: () => session.connection.get() === 'CONNECTED', sendInput: (i) => session.sendInput(i),
    };
    let closePanel = () => {};
    const openMap = async () => {
      const { MapEngine } = await import('../../../game/MapEngine');
      await MapEngine.load();
      return cancelled ? null : new MapEngine(host, link, quality, { names: { jungle: worldText('jungle').name, bootcamp: t('level_bootcamp') }, next: t('worldNext'), medals: worldMedals() });
    };
    const openLevel = async () => {
      const { GameEngine } = await import('../../../game/GameEngine');
      const module = await GameEngine.load(quality, stageOf);
      if (cancelled) return null;
      const game = new GameEngine(host, link, quality, stageOf, module);
      game.input.onCapture = setCaptured;
      game.onHit = (h) => setHit({ id: ++hitId, ...h });
      if (new URLSearchParams(location.search).has('debug')) void import('../../../game/debugPanel').then((m) => { if (!cancelled) closePanel = m.openDebugPanel(game); });
      return game;
    };
    void (map ? openMap() : openLevel()).then((game) => {
      if (!game) return;
      engine.current = game;
      void game.ready.then(() => {
        if (cancelled) return;
        setLoaded(missionId);
        if (new URLSearchParams(location.search).has('debug') || localStorage.getItem('sgmo.debug')) Object.assign(window, { sgmo: () => game.debug(), sgmoEngine: game });
      });
      session.onState = (s) => game.onState(s);
      session.onFx = (events) => {
        game.onFx(events);
        for (const e of events) {
          const line = news(e, session.view.get()?.players.find((p) => p.me)?.slot);
          if (!line) continue;
          const b: Bonus = { id: ++bonusId, ...line };
          setBonuses((l) => [...l.slice(-3), b]);
          setTimeout(() => setBonuses((l) => l.filter((x) => x.id !== b.id)), 2200);
        }
      };
      stop = () => { cancelled = true; closePanel(); session.onState = null; session.onFx = null; engine.current = null; setLoaded(null); setCaptured(false); setHit(null); game.dispose(); };
    }).catch((e: unknown) => { console.error('[game] could not start', e); setFailed(true); });
    return () => stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, missionId, leavingToLobby]);

  // Nobody moves until both screens show the level.
  const ready = loaded !== null && loaded === missionId;
  useEffect(() => { if (loaded && ready && phase === 'loading' && connection === 'CONNECTED') session.send('loaded', loaded); }, [ready, phase, connection, loaded]);
  const portal = view?.portal ?? null;
  useEffect(() => { setAsked(null); }, [phase, missionId, portal]);
  // The server may not let us in: a teammate can step off the portal at the last moment.
  useEffect(() => {
    if (asked !== 'enter') return;
    const id = setTimeout(() => setAsked(null), 2500);
    return () => clearTimeout(id);
  }, [asked]);

  const [best, setBest] = useState<number | null>(null);
  const finished = training && view?.phase === 'victory' ? view.seconds : null;
  useEffect(() => { setBest(finished === null ? null : recordTraining(finished)); }, [finished]);

  const flag = view?.phase === 'victory' ? view.players.find((p) => p.me)?.flag ?? 0 : 0;
  const place = view && !map ? placeOf(view) : null;
  useEffect(() => { if (place && flag > 0) recordFlag(place, flag); }, [place, flag]);

  const press = useCallback((key: 'jump' | 'crouch' | 'fire' | 'reload' | 'grenade' | 'ride', down: boolean) => engine.current?.input.press(key, down), []);
  const toggleProne = useCallback(() => engine.current?.input.toggleProne(), []);
  const steer = useCallback((mx: number, mz: number, sprint: boolean) => { const touch = engine.current?.input.touch; if (touch) { touch.mx = mx; touch.mz = mz; touch.sprint = sprint; } }, []);
  const drag = useCallback((dx: number, dy: number) => engine.current?.input.drag(dx, dy), []);
  const lookAround = useCallback((lx: number, ly: number) => { const touch = engine.current?.input.touch; if (touch) { touch.lx = lx; touch.ly = ly; } }, []);
  const skip = useCallback(() => session.send('skip'), []);
  const leave = () => { setLeaving(true); void session.leave(); };

  const me = view?.players.find((p) => p.me);
  const following = world && level && !training ? nextMission({ world, level }) : null;
  const ask = (what: 'next' | 'again' | 'map') => { setAsked(what); session.send(what === 'again' ? 'rematch' : what); };
  return {
    t, view, connection, visible, stage, failed, loaded: ready, bonuses, reward, progress, asked, worldText, training, best,
    text: world && !training && !map ? worldText(world) : null,
    /** The level that comes next, when this player may start it. */
    following: following && me?.host && levelUnlocked(progress, following) ? following : null,
    lastLevel: !training && following === null, leavingToMenu, leaving: leavingToMenu || leavingHome, press, toggleProne, steer, lookAround, drag, captured, hit, shoulder: view?.mode === 'shoulder',
    me, mate: view?.players.find((p) => !p.me),
    skip, again: () => ask('again'), next: () => ask('next'), toMap: () => ask('map'), medals: worldMedals(),
    enter: () => { setAsked('enter'); press('ride', true); press('ride', false); }, leave, askLeave: () => notify.confirmLeave(leave, () => void goHome()),
  };
}
export type PlayVM = ReturnType<typeof usePlay>;
