import type { Box, Level } from './level.ts';

/** Stairs before the flagpole: jumping from the last step reaches its top. */
const STEP = 1.4;
/** From the end of the fights to the stairs, from there to the pole, and what is left behind it. */
const [TO_STAIRS, TO_FLAG, BEHIND] = [3, 8.5, 10.5];

/** Adds the end every level shares: stairs and a flagpole. */
export function withFlag<T extends Pick<Level, 'length' | 'boxes'>>(level: T): T & Pick<Level, 'flagX'> {
  const from = level.length + TO_STAIRS;
  const stairs = [0.8, 1.6, 2.4, 3.2].map((h, i): Box => ({ x: from + STEP * (i + 0.5), z: 0, w: STEP, d: 4, h, look: 'step' }));
  const flagX = from + TO_FLAG;
  return { ...level, boxes: [...level.boxes, ...stairs], flagX, length: flagX + BEHIND };
}
