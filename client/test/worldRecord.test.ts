import { expect, it } from 'vitest';
import { recordFlag, worldMedals } from '../src/utils/worldRecord';

const memory = (initial?: string) => { let v = initial ?? null; return { getItem: () => v, setItem: (_: string, next: string) => { v = next; } }; };

it('keeps the best flag of each world', () => {
  const m = memory();
  expect(worldMedals(m)).toEqual({});
  recordFlag('jungle', 2500, m);
  recordFlag('jungle', 500, m);
  recordFlag('bootcamp', 5000, m);
  expect(worldMedals(m)).toEqual({ jungle: 'silver', bootcamp: 'gold' });
});

it('survives damaged data and unknown worlds', () => {
  for (const bad of ['{', 'null', '[]', '{"jungle":"x","moon":5000}']) expect(worldMedals(memory(bad))).toEqual({});
});
