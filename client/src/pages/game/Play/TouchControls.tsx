import { IonButton } from '@ionic/react';
import { useEffect, useRef, type PointerEvent } from 'react';
import type { PlayVM } from './PlayLogic';

const RADIUS = 52;

/** Pushing the stick this far past its rim, forwards, sprints. */
const SPRINT_PUSH = 1.25;

/** Virtual stick and buttons; each finger is tracked separately. Shown only on touch screens (CSS). */
export function TouchControls({ vm }: { vm: PlayVM }) {
  const { t } = vm;
  const knob = useRef<HTMLDivElement>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);

  // Inside an Ionic button the browser takes a sliding finger for scrolling and cancels it. React's own touch listeners can't prevent that.
  const pads = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = pads.current;
    const keep = (e: TouchEvent) => e.preventDefault();
    el?.addEventListener('touchstart', keep, { passive: false });
    return () => el?.removeEventListener('touchstart', keep);
  }, []);

  const place = (x: number, y: number) => { knob.current?.style.setProperty('--x', `${x}px`); knob.current?.style.setProperty('--y', `${y}px`); };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    finger.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    e.currentTarget.setPointerCapture(e.pointerId);
    move(e);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const f = finger.current;
    if (!f || f.id !== e.pointerId) return;
    let x = (e.clientX - f.x) / RADIUS;
    let y = (e.clientY - f.y) / RADIUS;
    const len = Math.hypot(x, y);
    const sprint = len > SPRINT_PUSH && y < -0.7 * len;
    if (len > 1) { x /= len; y /= len; }
    place(x * RADIUS, y * RADIUS);
    vm.steer(len < 0.18 ? 0 : x, len < 0.18 ? 0 : y, sprint);
  };
  const up = () => { finger.current = null; place(0, 0); vm.steer(0, 0, false); };
  /** Third-person mode: the finger that fires can also aim. */
  const aiming = useRef<{ id: number; x: number; y: number } | null>(null);
  const aimWhileFiring = (e: PointerEvent) => {
    const f = aiming.current;
    if (f?.id === e.pointerId) vm.drag(e.clientX - f.x, e.clientY - f.y);
    aiming.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const hold = (key: 'jump' | 'crouch' | 'fire' | 'reload' | 'grenade' | 'ride') => ({
    onPointerDown: (e: PointerEvent) => { e.preventDefault(); vm.press(key, true); },
    onPointerUp: () => vm.press(key, false), onPointerCancel: () => vm.press(key, false), onPointerLeave: () => vm.press(key, false),
  });
  return (
    <div className="touch">
      <div className="stick" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><div className="knob" ref={knob} /></div>
      <div className="pads" ref={pads}>
        {vm.shoulder && <IonButton className="pad pad-reload" fill="outline" {...hold('reload')}>{t('reload')}</IonButton>}
        {vm.shoulder && <IonButton className="pad pad-grenade" fill="outline" disabled={!vm.me?.grenades} {...hold('grenade')}>{t('grenade')}</IonButton>}
        <IonButton className="pad pad-prone" fill={vm.me?.prone ? 'solid' : 'outline'} color={vm.me?.prone ? 'warning' : undefined} aria-pressed={vm.me?.prone ?? false} data-testid="prone"
          onPointerDown={(e: PointerEvent) => { e.preventDefault(); vm.toggleProne(); }}>{t('prone')}</IonButton>
        {(vm.me?.canRide || vm.me?.riding) && <IonButton className="pad pad-ride" data-testid="ride" {...hold('ride')}>{t(vm.me.riding ? 'dismount' : 'mount')}</IonButton>}
        <IonButton className="pad pad-crouch" fill="outline" {...hold('crouch')}>{t('crouch')}</IonButton>
        <IonButton className="pad pad-jump" fill="outline" {...hold('jump')}>{t('jump')}</IonButton>
        <IonButton className="pad pad-fire" fill="outline" {...hold('fire')}
          onPointerDown={(e: PointerEvent) => { hold('fire').onPointerDown(e); aiming.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; }} onPointerMove={aimWhileFiring}>{t('fire')}</IonButton>
      </div>
    </div>
  );
}
