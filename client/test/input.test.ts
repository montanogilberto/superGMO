import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Input } from '../src/game/Input';

const page = new EventTarget();
const key = (type: string, code: string) => page.dispatchEvent(Object.assign(new Event(type), { code, repeat: false }));
beforeEach(() => { vi.stubGlobal('addEventListener', page.addEventListener.bind(page)); vi.stubGlobal('HTMLInputElement', class {}); vi.stubGlobal('document', { pointerLockElement: null }); });
afterEach(() => vi.unstubAllGlobals());

it('a quick press of E is not lost, however long the frame takes', async () => {
  const input = new Input(new EventTarget() as HTMLElement);
  key('keydown', 'KeyE'); key('keyup', 'KeyE');
  await new Promise((r) => setTimeout(r, 250));
  input.read(); // drawing reads too, and must not use it up
  const seen = Array.from({ length: 5 }, () => { const { ride } = input.read(); input.taken(); return ride; });
  expect(seen).toEqual([true, true, true, false, false]);
  key('keydown', 'KeyE'); key('keyup', 'KeyE');
  input.forget();
  expect(input.read().ride).toBe(false);
  input.dispose();
});

it('the look stick turns the view, and the move stick only when nothing else does', () => {
  vi.stubGlobal('document', Object.assign(new EventTarget(), { pointerLockElement: null }));
  const input = new Input(new EventTarget() as HTMLElement, true);
  input.touch.lx = 1; input.touch.mx = -1;
  input.glide(0.1);
  const turned = input.look.yaw;
  expect(turned).toBeGreaterThan(0.2);
  input.touch.lx = 0;
  input.glide(0.1);
  expect(input.look.yaw).toBeLessThan(turned);
  const followed = input.look.yaw;
  input.touch.fire = true;
  input.glide(0.1);
  expect(input.look.yaw).toBe(followed);
  input.dispose();
});
