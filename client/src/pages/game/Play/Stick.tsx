import { useRef, type PointerEvent } from 'react';

const DEAD = 0.18;
/** Pushing this far past the rim counts as pushing hard. */
const HARD = 1.25;

/**
 * Virtual stick. It appears under the finger anywhere in its zone, so nobody has to look for it, and goes back to its place on release.
 * `onMove` gets -1..1 on each axis, down positive.
 */
export function Stick({ className, radius, onMove }: { className: string; radius: number; onMove: (x: number, y: number, hard: boolean) => void }) {
  const base = useRef<HTMLDivElement>(null);
  const finger = useRef<{ id: number; x: number; y: number } | null>(null);
  const set = (vars: Record<string, number>) => { for (const [k, v] of Object.entries(vars)) base.current?.style.setProperty(k, `${v}px`); };

  const move = (e: PointerEvent) => {
    const f = finger.current;
    if (f?.id !== e.pointerId) return;
    let x = (e.clientX - f.x) / radius;
    let y = (e.clientY - f.y) / radius;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    set({ '--x': x * radius, '--y': y * radius });
    onMove(len < DEAD ? 0 : x, len < DEAD ? 0 : y, len > HARD);
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (finger.current || !base.current) return;
    const r = base.current.getBoundingClientRect();
    // Far enough from the edges of the screen to push every way.
    const x = Math.min(innerWidth - radius, Math.max(radius, e.clientX));
    const y = Math.min(innerHeight - radius, Math.max(radius, e.clientY));
    finger.current = { id: e.pointerId, x, y };
    e.currentTarget.setPointerCapture(e.pointerId);
    set({ '--bx': x - r.left - r.width / 2, '--by': y - r.top - r.height / 2 });
    move(e);
  };
  const up = (e: PointerEvent) => {
    if (finger.current?.id !== e.pointerId) return;
    finger.current = null;
    set({ '--x': 0, '--y': 0, '--bx': 0, '--by': 0 });
    onMove(0, 0, false);
  };
  return (
    <div className={`touch-zone ${className}-zone`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      <div className={`stick-base ${className}`} ref={base}><div className="knob" /></div>
    </div>
  );
}
