import { expect, it } from 'vitest';
import { clockText, recordTraining } from '../src/utils/trainingRecord';

it("keeps the best time of the day and starts again the next one", () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
  const today = new Date(2026, 11, 27, 9);
  expect(recordTraining(80, today, storage)).toBe(80);
  expect(recordTraining(95, today, storage)).toBe(80);
  expect(recordTraining(71.5, today, storage)).toBe(71.5);
  expect(recordTraining(99, new Date(2026, 11, 28, 9), storage)).toBe(99);
  data.set('sgmo.training', '{broken');
  expect(recordTraining(60, today, storage)).toBe(60);
});

it('writes times as minutes and seconds', () => {
  expect([clockText(5), clockText(83.9), clockText(83.44, true), clockText(59.96, true)]).toEqual(['0:05', '1:23', '1:23.4', '1:00.0']);
});
