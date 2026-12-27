import { IonButton } from '@ionic/react';
import { useRef, type PointerEvent } from 'react';
import type { PlayVM } from './PlayLogic';

const RADIUS = 52;

/** Virtual stick and buttons; each finger is tracked separately. Shown only on touch screens (CSS). */
export function TouchControls({ vm }: { vm: PlayVM }) {
  const { t } = vm;
  const knob = useRef<HTMLDivElement>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);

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
    if (len > 1) { x /= len; y /= len; }
    place(x * RADIUS, y * RADIUS);
    vm.steer(len < 0.18 ? 0 : x, len < 0.18 ? 0 : y);
  };
  const up = () => { finger.current = null; place(0, 0); vm.steer(0, 0); };
  const hold = (key: 'jump' | 'crouch' | 'fire') => ({
    onPointerDown: (e: PointerEvent) => { e.preventDefault(); vm.press(key, true); },
    onPointerUp: () => vm.press(key, false), onPointerCancel: () => vm.press(key, false), onPointerLeave: () => vm.press(key, false),
  });
  return (
    <div className="touch">
      <div className="stick" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><div className="knob" ref={knob} /></div>
      <div className="pads">
        <IonButton className="pad" fill="outline" {...hold('crouch')}>{t('crouch')}</IonButton>
        <IonButton className="pad" fill="outline" {...hold('jump')}>{t('jump')}</IonButton>
        <IonButton className="pad pad-fire" color="danger" {...hold('fire')}>{t('fire')}</IonButton>
      </div>
    </div>
  );
}
