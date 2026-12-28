/** Seconds the character keeps facing the crosshair after the last shot, so bursts don't make it spin. */
const HOLD = 0.6;
const TURN_SPEED = 14;
/** Turning to shoot is quicker than turning to run. */
const AIM_SPEED = 30;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Third-person mode: the character faces where it runs, and the crosshair while it shoots. Standing still, it stays as it was. */
export class Heading {
  yaw = 0;
  /** As drawn: turns gradually. */
  shown = 0;
  /** 0 to 1: how much the body leans with the view, as drawn. */
  lean = 0;
  private hold = 0;

  get aiming(): boolean { return this.hold > 0; }

  reset(yaw: number): void { this.yaw = this.shown = yaw; this.hold = 0; }

  /** One tick. `run`: direction of movement, or null when standing. Returns where to face. */
  next(aim: number, run: number | null, attacking: boolean, dt: number): number {
    this.hold = attacking ? HOLD : Math.max(0, this.hold - dt);
    if (this.aiming) this.yaw = aim; else if (run !== null) this.yaw = run;
    return this.yaw;
  }

  /** Call every frame. */
  draw(dt: number): number {
    const k = 1 - Math.exp(-(this.aiming ? AIM_SPEED : TURN_SPEED) * dt);
    this.shown = wrap(this.shown + wrap(this.yaw - this.shown) * k);
    this.lean += ((this.aiming ? 1 : 0) - this.lean) * k;
    return this.shown;
  }
}
