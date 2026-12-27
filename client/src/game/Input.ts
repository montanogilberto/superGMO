export interface Intent { mx: number; mz: number; jump: boolean; crouch: boolean; fire: boolean; mouseAim: boolean }

/** Keyboard, mouse and touch merged into one intent per tick. */
export class Input {
  readonly touch = { mx: 0, mz: 0, jump: false, crouch: false, fire: false };
  readonly pointer = { x: 0, y: 0 };
  private readonly keys = new Set<string>();
  private mouseDown = false;
  private readonly abort = new AbortController();

  constructor(surface: HTMLElement) {
    const o = { signal: this.abort.signal };
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
    }, o);
    addEventListener('keyup', (e) => this.keys.delete(e.code), o);
    addEventListener('blur', () => { this.keys.clear(); this.mouseDown = false; }, o);
    surface.addEventListener('pointermove', (e) => { this.pointer.x = e.clientX; this.pointer.y = e.clientY; }, o);
    surface.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.mouseDown = true; } }, o);
    addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') this.mouseDown = false; }, o);
    surface.addEventListener('contextmenu', (e) => e.preventDefault(), o);
  }

  read(): Intent {
    const k = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0) + this.touch.mx;
    let mz = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0) + this.touch.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    return {
      mx, mz, jump: k('Space') || this.touch.jump, crouch: k('KeyC', 'ShiftLeft', 'ShiftRight') || this.touch.crouch,
      fire: this.mouseDown || k('KeyJ', 'Enter') || this.touch.fire, mouseAim: this.mouseDown,
    };
  }

  dispose(): void { this.abort.abort(); }
}
