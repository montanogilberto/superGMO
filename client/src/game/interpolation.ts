import { TICK_RATE, wrapAngle } from '@sgmo/shared';

const TICK_MS = 1000 / TICK_RATE;

/** Estimates the server tick at the current instant, smoothing out arrival jitter. */
export class ServerClock {
  private offset: number | null = null;
  observe(tick: number, now: number): void {
    const sample = tick * TICK_MS - now;
    // The fastest packets are the most truthful: jump forward to them, drift back slowly.
    if (this.offset === null || Math.abs(sample - this.offset) > 1000) this.offset = sample;
    else if (sample > this.offset) this.offset += (sample - this.offset) * 0.25;
    else this.offset += (sample - this.offset) * 0.02;
  }
  tickAt(now: number): number { return this.offset === null ? 0 : (now + this.offset) / TICK_MS; }
}

export interface Pose { x: number; y: number; z: number; facing: number }

/** Positions of one remote entity over the last instants, sampled slightly in the past. */
export class Track {
  private readonly points: (Pose & { tick: number })[] = [];
  push(tick: number, p: Pose): void {
    const last = this.points.at(-1);
    if (last && tick <= last.tick) return;
    // Teleports (respawn) must not be drawn as a fast slide.
    if (last && Math.hypot(p.x - last.x, p.z - last.z) > 4) this.points.length = 0;
    this.points.push({ tick, x: p.x, y: p.y, z: p.z, facing: p.facing });
    if (this.points.length > 30) this.points.shift();
  }
  sample(tick: number): Pose | null {
    const pts = this.points;
    if (pts.length === 0) return null;
    if (tick <= pts[0]!.tick) return pts[0]!;
    for (let i = pts.length - 1; i > 0; i--) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      if (tick < a.tick) continue;
      const k = Math.min(1, (tick - a.tick) / (b.tick - a.tick));
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, facing: a.facing + wrapAngle(b.facing - a.facing) * k };
    }
    return pts.at(-1)!;
  }
}
