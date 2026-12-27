export interface Intent { mx: number; mz: number; jump: boolean; crouch: boolean; fire: boolean; mouseAim: boolean; sprint: boolean; reload: boolean }
/** Where the player looks, in radians. Yaw 0 = along the level (+X); up is positive. */
export interface Look { yaw: number; pitch: number }

const MOUSE_SPEED = 0.0023;
const TOUCH_SPEED = 0.0065;
const LOOK_DOWN = -0.9;
const LOOK_UP = 0.9;

/** Keyboard, mouse and touch merged into one intent per tick. */
export class Input {
  readonly touch = { mx: 0, mz: 0, jump: false, crouch: false, fire: false, sprint: false, reload: false };
  readonly pointer = { x: 0, y: 0 };
  /** Only changes with `freeLook`. */
  readonly look: Look = { yaw: 0, pitch: -0.08 };
  /** With `freeLook`: whether the mouse is captured. */
  onCapture: ((captured: boolean) => void) | null = null;
  private readonly keys = new Set<string>();
  private mouseDown = false;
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
  }

  read(): Intent {
    const k = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const shift = k('ShiftLeft', 'ShiftRight');
    let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0) + this.touch.mx;
    let mz = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0) + this.touch.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    return {
      mx, mz, jump: k('Space') || this.touch.jump, crouch: k('KeyC') || (shift && !this.freeLook) || this.touch.crouch,
      fire: this.mouseDown || k('KeyJ', 'Enter') || this.touch.fire, mouseAim: this.mouseDown,
      sprint: this.freeLook && (shift || this.touch.sprint), reload: this.freeLook && (k('KeyR') || this.touch.reload),
    };
  }

  dispose(): void { this.release(); this.abort.abort(); }
}
