import { describe, expect, it } from 'vitest';
import { renderBlast, type Blast } from '../src/game/gunshots';

const RATE = 48000;
const energy = (d: Float32Array, from: number, to: number) => {
  const part = d.subarray(from * RATE, to * RATE);
  return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length);
};

describe('gunshots', () => {
  it.each<Blast>(['rifle', 'heavy', 'spread', 'enemy', 'boom', 'bigBoom', 'reload'])('%s is audible, does not clip and ends in silence', (name) => {
    const d = renderBlast(name, RATE);
    expect(d.every(Number.isFinite)).toBe(true);
    expect(d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeCloseTo(1, 1);
    expect(d[d.length - 1]).toBeCloseTo(0, 5);
  });

  it.each<Blast>(['rifle', 'heavy', 'spread', 'enemy'])('%s hits at once and leaves an echo', (name) => {
    const d = renderBlast(name, RATE);
    expect(energy(d, 0, 0.03)).toBeGreaterThan(5 * energy(d, 0.15, 0.3));
    expect(energy(d, 0.15, 0.3)).toBeGreaterThan(0.003);
  });
});
