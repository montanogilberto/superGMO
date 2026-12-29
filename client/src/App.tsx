import { IonApp, IonRouterOutlet, useIonRouter } from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import { useEffect } from 'react';
import { Navigate, Route, useLocation } from 'react-router-dom';
import { FullscreenKeeper } from './components/FullscreenButton';
import type { StringKey } from './i18n/strings';
import { session } from './net/GameSession';
import HowToPlayPage from './pages/game/HowToPlayPage';
import JoinPage from './pages/game/JoinPage';
import LobbyPage from './pages/game/LobbyPage';
import MenuPage from './pages/game/MenuPage';
import OptionsPage from './pages/game/OptionsPage';
import PlayPage from './pages/game/PlayPage';
import WorldsPage from './pages/game/WorldsPage';
import { useStore } from './utils/store';
import { useNotify } from './utils/useNotify';

/** Moves both players between lobby, game and menu when the server changes phase or ends the session. */
function SessionNavigator() {
  const router = useIonRouter();
  const { pathname } = useLocation();
  const phase = useStore(session.view)?.phase;
  const ended = useStore(session.ended);
  const notify = useNotify();

  useEffect(() => {
    if (!phase) return;
    const target = phase === 'lobby' ? '/lobby' : '/play';
    if (pathname !== target) router.push(target, 'root', 'replace');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, pathname]);

  useEffect(() => {
    if (!ended) return;
    if (ended !== 'left') notify.say(`end_${ended}` as StringKey, 'danger');
    if (pathname === '/lobby' || pathname === '/play') router.push('/', 'root', 'replace');
    session.ended.set(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended]);
  return null;
}

export function App() {
  return (
    <IonApp>
      <IonReactRouter>
        <SessionNavigator />
        <FullscreenKeeper />
        <IonRouterOutlet animated={false}>
          <Route path="/" element={<MenuPage />} />
          <Route path="/lobby" element={<LobbyPage />} />
          <Route path="/join" element={<JoinPage />} />
          <Route path="/join/:token" element={<JoinPage />} />
          <Route path="/play" element={<PlayPage />} />
          <Route path="/worlds" element={<WorldsPage />} />
          <Route path="/how-to-play" element={<HowToPlayPage />} />
          <Route path="/options" element={<OptionsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </IonRouterOutlet>
      </IonReactRouter>
    </IonApp>
  );
}
