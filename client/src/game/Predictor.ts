import { MOVE, stepMovement, type Bounds, type Level, type MoveRules, type Mover, type PlayerInput } from '@sgmo/shared';

const copy = (to: Mover, from: Mover) => {
  to.x = from.x; to.y = from.y; to.z = from.z; to.vy = from.vy; to.facing = from.facing; to.crouch = from.crouch; to.prone = from.prone; to.grounded = from.grounded; to.riding = from.riding; to.climbing = from.climbing; to.haste = from.haste;
};
/** Bigger corrections (respawn, teleport) snap instead of sliding. */
const SNAP_DISTANCE = 3;

/**
 * Client-side prediction with server reconciliation: moves the local character at once, then, for every
 * server state, restarts from the authoritative position and replays the inputs it hasn't seen yet.
 */
export class Predictor {
  readonly now: Mover = { x: 0, y: 0, z: 0, vy: 0, facing: 0, crouch: false, prone: false, grounded: true, riding: false, climbing: false, haste: 0 };
  private readonly prev: Mover = { ...this.now };
  private readonly error = { x: 0, y: 0, z: 0 };
  private pending: PlayerInput[] = [];
  private seq = 0;
  private readonly step: (m: Mover, i: PlayerInput, bounds: Bounds) => void;
  /** `step`: how the character moves, when it is not in a level. */
  constructor(level: Level | null, rules: MoveRules = MOVE.side, step?: (m: Mover, i: PlayerInput, bounds: Bounds) => void) {
    this.step = step ?? ((m, i, bounds) => stepMovement(m, i, bounds, level!, rules));
  }

  get unacknowledged(): number { return this.pending.length; }
  nextSeq(): number { return ++this.seq; }

  apply(input: PlayerInput, bounds: Bounds): void {
    copy(this.prev, this.now);
    this.step(this.now, input, bounds);
    this.pending.push(input);
    if (this.pending.length > 120) this.pending.shift();
  }

  reconcile(server: Mover, lastSeq: number, bounds: Bounds): void {
    this.seq = Math.max(this.seq, lastSeq);
    this.pending = this.pending.filter((i) => i.seq > lastSeq);
    const { x, y, z } = this.now;
    copy(this.now, server);
    for (const i of this.pending) this.step(this.now, i, bounds);
    const dx = x - this.now.x;
    const dy = y - this.now.y;
    const dz = z - this.now.z;
    this.prev.x -= dx; this.prev.y -= dy; this.prev.z -= dz;
    if (Math.hypot(dx, dy, dz) > SNAP_DISTANCE) { this.error.x = this.error.y = this.error.z = 0; copy(this.prev, this.now); return; }
    // Keep drawing where the player was; the difference fades out over a few frames.
    this.error.x += dx; this.error.y += dy; this.error.z += dz;
  }

  /** Not in control (downed, paused): follow the server. */
  follow(server: Mover, lastSeq: number, bounds: Bounds): void {
    this.pending = [];
    this.reconcile(server, lastSeq, bounds);
  }

  /** Position to draw. `alpha` is the fraction of the current tick already elapsed. */
  sample(alpha: number, dt: number): { x: number; y: number; z: number } {
    const k = Math.exp(-12 * dt);
    this.error.x *= k; this.error.y *= k; this.error.z *= k;
    const mix = (a: number, b: number) => a + (b - a) * alpha;
    return { x: mix(this.prev.x, this.now.x) + this.error.x, y: mix(this.prev.y, this.now.y) + this.error.y, z: mix(this.prev.z, this.now.z) + this.error.z };
  }

  /** Ends the tick interpolation when no input was applied this tick. */
  settle(): void { copy(this.prev, this.now); }
}
