import { useIonRouter, useIonViewDidLeave, useIonViewWillEnter } from '@ionic/react';
import { CODE_LENGTH, type CharacterId, type LoadoutId } from '@sgmo/shared';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { redeemInvite } from '../../../api/roomsApi';
import { useT } from '../../../i18n/useT';
import { session } from '../../../net/GameSession';
import { settings, updateSettings } from '../../../utils/settings';
import { useStore } from '../../../utils/store';
import { useNotify } from '../../../utils/useNotify';

export function useJoin() {
  const t = useT();
  const router = useIonRouter();
  const notify = useNotify();
  const { token } = useParams<{ token?: string }>();
  const [code, setCode] = useState('');
  const [name, setName] = useState(settings.get().name);
  const { character: chosen, loadout } = useStore(settings);
  const character = chosen ?? 'gilbertito';
  const [busy, setBusy] = useState(false);
  useIonViewWillEnter(() => setName(settings.get().name));
  useIonViewDidLeave(() => setCode('')); // not on entering: a slow device would erase what was just typed

  // Joining takes a tap on purpose: link previews open pages in the background and would spend
  // the single-use invitation before the player arrives.
  const join = async () => {
    if (busy) return;
    setBusy(true);
    updateSettings({ name: name.trim() });
    try { await session.join(await redeemInvite(token ?? code, name.trim(), character, loadout)); updateSettings({ character, equipped: true }); } catch (e) { notify.error(e); } finally { setBusy(false); }
  };
  return {
    t, busy, code, name, character, setCharacter: (c: CharacterId) => updateSettings({ character: c }), loadout, setLoadout: (w: LoadoutId) => updateSettings({ loadout: w }), invited: token !== undefined, canJoin: token !== undefined || code.length === CODE_LENGTH,
    setName, setCode: (v: string) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)), join, back: () => router.push('/', 'back', 'replace'),
  };
}
export type JoinVM = ReturnType<typeof useJoin>;
