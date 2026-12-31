import { expect, it } from 'vitest';
import { PRESENCE_TTL_MS, Presence } from '../src/Presence.ts';
import { URL_, pair, sleep } from './harness.ts';

const online = async () => {
  const res = await fetch(`${URL_}/api/online`);
  expect(res.status).toBe(200);
  expect(res.headers.get('access-control-allow-origin')).toBe('*');
  return await res.json() as unknown;
};
const reaches = async (players: number) => {
  for (let i = 0; i < 50; i++) { if ((await online() as { players: number }).players === players) return; await sleep(50); }
  expect(await online()).toEqual({ players });
};

it('counts people in rooms, and says nothing else about them', async () => {
  expect(await online()).toEqual({ players: 0 });
  const { h, g } = await pair();
  expect(await online()).toEqual({ players: 2 });
  await g.room.leave();
  await reaches(1);
  await h.room.leave();
  await reaches(0);
});

it('counts whoever has the game open, in a room or not, once each', async () => {
  const [a, b] = ['a'.repeat(24), 'b'.repeat(24)];
  const say = async (path: string) => (await fetch(`${URL_}/api/presence/${path}`, { method: 'POST' })).status;
  expect(await say(a)).toBe(204); expect(await say(a)).toBe(204); expect(await say(b)).toBe(204);
  expect(await online()).toEqual({ players: 2 });
  expect(await say('no')).toBe(400);
  expect(await say(`${a}/leave`)).toBe(204); expect(await say(`${b}/leave`)).toBe(204);
  expect(await online()).toEqual({ players: 0 });
});

it('forgets a page that stops answering', () => {
  let now = 0;
  const p = new Presence(() => now);
  p.beat('a'.repeat(24)); now = PRESENCE_TTL_MS; p.beat('b'.repeat(24));
  expect(p.count()).toBe(2);
  now += 1;
  expect(p.count()).toBe(1);
});
