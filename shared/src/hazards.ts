import { TICK_RATE } from './config.ts';
import type { Area, Hazard, Level } from './level.ts';

/** Feet higher than this are clear of pools and conveyor belts. */
export const POOL_HEIGHT = 0.3;

export const inArea = (a: Area, x: number, z: number, margin = 0): boolean => Math.abs(x - a.x) < a.w / 2 + margin && Math.abs(z - a.z) < a.d / 2 + margin;

type Pulse = Extract<Hazard, { type: 'pulse' }>;
/** `k` runs from 0 to 1 within the stage; `cycle` numbers the firings. */
export function pulseAt(h: Pulse, tick: number): { stage: 'idle' | 'warn' | 'active'; k: number; cycle: number } {
  const time = tick / TICK_RATE + h.phase;
  const cycle = Math.floor(time / h.period);
  const t = time - cycle * h.period;
  const warnAt = h.period - h.active - h.warn;
  if (t < warnAt) return { stage: 'idle', k: t / warnAt, cycle };
  if (t < warnAt + h.warn) return { stage: 'warn', k: (t - warnAt) / h.warn, cycle };
  return { stage: 'active', k: (t - warnAt - h.warn) / h.active, cycle };
}

/** What the ground does to someone walking here. */
export function groundEffect(level: Level, x: number, y: number, z: number): { slow: number; vx: number; vz: number } {
  let slow = 1; let vx = 0; let vz = 0;
  for (const h of level.hazards) {
    if (h.type === 'pulse' || !inArea(h, x, z)) continue;
    if (h.type === 'pool') { if (y < POOL_HEIGHT) slow = Math.min(slow, h.slow); }
    else if (h.air || y < POOL_HEIGHT) { vx += h.vx; vz += h.vz; }
  }
  return { slow, vx, vz };
}
