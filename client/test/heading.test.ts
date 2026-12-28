import { expect, it } from 'vitest';
import { Heading } from '../src/game/Heading';

it('faces where it runs, the crosshair while shooting, and stays put when standing', () => {
  const h = new Heading();
  h.reset(0);
  expect(h.next(0, Math.PI / 2, false, 0.03)).toBe(Math.PI / 2);
  expect(h.next(0, null, false, 0.03)).toBe(Math.PI / 2);
  expect(h.next(0.2, Math.PI / 2, true, 0.03)).toBe(0.2);
  expect(h.next(0.2, Math.PI / 2, false, 0.3)).toBe(0.2);
  expect(h.next(0.2, Math.PI / 2, false, 0.4)).toBe(Math.PI / 2);
});

it('is drawn turning the short way round', () => {
  const h = new Heading();
  h.reset(3);
  h.next(0, -3, false, 0.03);
  expect(Math.abs(h.draw(0.03))).toBeGreaterThan(3);
});
