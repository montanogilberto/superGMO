export interface Intent { mx: number; mz: number; jump: boolean; crouch: boolean; prone: boolean; fire: boolean; mouseAim: boolean; sprint: boolean; reload: boolean; grenade: boolean; ride: boolean }
/** Where the player looks, in radians. Yaw 0 = along the level (+X); up is positive. */
export interface Look { yaw: number; pitch: number }

const MOUSE_SPEED = 0.0023;
const TOUCH_SPEED = 0.0065;
const LOOK_DOWN = -0.9;
const LOOK_UP = 0.9;
/** Longer than the pause between two rifle shots. */
const RECOVER_AFTER = 0.2;
const RECOVER_SPEED = 9;
/** Milliseconds: a few ticks. */
const RIDE_PRESS = 100;

/** Keyboard, mouse and touch merged into one intent per tick. */
export class Input {
  readonly touch = { mx: 0, mz: 0, jump: false, crouch: false, fire: false, sprint: false, reload: false, grenade: false, ride: false };
  readonly pointer = { x: 0, y: 0 };
  /** Only changes with `freeLook`. */
  readonly look: Look = { yaw: 0, pitch: -0.08 };
  /** With `freeLook`: whether the mouse is captured. */
  onCapture: ((captured: boolean) => void) | null = null;
  private readonly keys = new Set<string>();
  private mouseDown = false;
  /** Lying down stays on until the player gets up, unlike crouching. */
  private prone = false;
  /** A quick press of the riding button counts until this time, or it could fall between two reads. */
  private rideUntil = 0;
  /** Upward kick of the weapon not yet undone, and seconds since the last one. */
  private kicked = 0;
  private sinceKick = 0;
  private readonly abort = new AbortController();
  private readonly surface: HTMLElement;
  private readonly freeLook: boolean;

  /** `freeLook`: the mouse is captured and turns the view, as does dragging a finger. */
  constructor(surface: HTMLElement, freeLook = false) {
    this.surface = surface;
    this.freeLook = freeLook;
    const o = { signal: this.abort.signal };
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'KeyE') this.rideUntil = performance.now() + RIDE_PRESS;
      if (e.code === 'KeyZ') this.toggleProne();
      else if (['Space', 'KeyC', 'ShiftLeft', 'ShiftRight'].includes(e.code)) this.getUp();
    }, o);
    addEventListener('keyup', (e) => this.keys.delete(e.code), o);
    addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; }, o);
    surface.addEventListener('pointermove', (e) => { this.pointer.x = e.clientX; this.pointer.y = e.clientY; }, o);
    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      this.pointer.x = e.clientX; this.pointer.y = e.clientY;
      // The first click only captures the mouse.
      if (freeLook && !this.captured) this.capture(); else this.mouseDown = true;
    }, o);
    addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') this.mouseDown = false; }, o);
    surface.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    if (freeLook) this.listenLook(o);
  }

  toggleProne(): void { this.prone = !this.prone; }
  getUp(): void { this.prone = false; }

  /** A touch button pressed or released. */
  press(key: 'jump' | 'crouch' | 'fire' | 'reload' | 'grenade' | 'ride', down: boolean): void {
    this.touch[key] = down;
    if (down && key === 'ride') this.rideUntil = performance.now() + RIDE_PRESS;
    if (down && (key === 'jump' || key === 'crouch')) this.getUp();
  }

  private get captured(): boolean { return document.pointerLockElement === this.surface; }

  private capture(): void {
    // Rejected when the player has just pressed Esc: the hint stays and the next click works.
    void Promise.resolve(this.surface.requestPointerLock()).catch(() => undefined);
  }

  /** Gives the mouse back, for example to use the buttons on the result screen. */
  release(): void { if (this.captured) document.exitPointerLock(); }

  private listenLook(o: { signal: AbortSignal }): void {
    document.addEventListener('pointerlockchange', () => { if (!this.captured) this.mouseDown = false; this.onCapture?.(this.captured); }, o);
    document.addEventListener('mousemove', (e) => { if (this.captured) this.turn(e.movementX * MOUSE_SPEED, e.movementY * MOUSE_SPEED); }, o);
    const fingers = new Map<number, { x: number; y: number }>();
    this.surface.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); }, o);
    this.surface.addEventListener('pointermove', (e) => {
      const f = fingers.get(e.pointerId);
      if (!f) return;
      this.drag(e.clientX - f.x, e.clientY - f.y);
      f.x = e.clientX; f.y = e.clientY;
    }, o);
    for (const end of ['pointerup', 'pointercancel'] as const) addEventListener(end, (e) => fingers.delete(e.pointerId), o);
  }

  /** A finger moved this many pixels. */
  drag(dx: number, dy: number): void { this.turn(dx * TOUCH_SPEED, dy * TOUCH_SPEED); }

  private turn(right: number, down: number): void {
    if (!this.freeLook) return;
    this.look.yaw = Math.atan2(Math.sin(this.look.yaw + right), Math.cos(this.look.yaw + right));
    this.look.pitch = Math.max(LOOK_DOWN, Math.min(LOOK_UP, this.look.pitch - down));
    // What the player corrects by hand must not be undone again afterwards.
    if (down > 0) this.kicked = Math.max(0, this.kicked - down);
  }

  /** Recoil: moves the view up and to one side, so the player has to hold the weapon down. */
  kick(up: number, side: number): void {
    const from = this.look.pitch;
    this.turn(side, -up);
    this.kicked += this.look.pitch - from;
    this.sinceKick = 0;
  }

  /** Call every frame: once the shooting stops, the view returns to where it was aimed. */
  steady(dt: number): void {
    this.sinceKick += dt;
    if (this.kicked === 0 || this.sinceKick < RECOVER_AFTER) return;
    const back = this.kicked < 0.0005 ? this.kicked : this.kicked * (1 - Math.exp(-RECOVER_SPEED * dt));
    this.kicked -= back;
    this.look.pitch -= back;
  }

  read(): Intent {
    const k = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const shift = k('ShiftLeft', 'ShiftRight');
    let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0) + this.touch.mx;
    let mz = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0) + this.touch.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    return {
      mx, mz, jump: k('Space') || this.touch.jump, crouch: k('KeyC') || (shift && !this.freeLook) || this.touch.crouch, prone: this.prone,
      fire: this.mouseDown || k('KeyJ', 'Enter') || this.touch.fire, mouseAim: this.mouseDown,
      sprint: this.freeLook && (shift || this.touch.sprint), reload: this.freeLook && (k('KeyR') || this.touch.reload),
      grenade: this.freeLook && (k('KeyG') || this.touch.grenade), ride: k('KeyE') || this.touch.ride || performance.now() < this.rideUntil,
    };
  }

  dispose(): void { this.release(); this.abort.abort(); }
}
