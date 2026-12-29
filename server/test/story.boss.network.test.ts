import { expect, it } from 'vitest';
import { Bot } from './bot.ts';
import { connect, env, post, progressToken, until } from './harness.ts';

env.story = true;
env.startZone = 99;

it('the boss is presented, and once it falls the ending comes before the flag and the result', async () => {
  const { body } = await post('/api/rooms', { solo: true, mission: { world: 'jungle', level: 5 }, progress: progressToken({ jungle: 4 }) });
  const p = await connect(body);
  const bot = new Bot(p.room.sessionId);
  const told: string[] = [];
  let seen = 0;
  p.room.onStateChange((s) => { const now = `${s.phase}:${s.scene}`; if (told.at(-1) !== now) told.push(now); });
  const timer = setInterval(() => {
    const s = p.room.state;
    if (s.phase === 'story') p.room.send('skip');
    if (s.phase === 'gameover') p.room.send('rematch');
    if (s.phase !== 'playing') return;
    bot.onFx(p.fx.slice(seen), s.tick);
    seen = p.fx.length;
    p.room.send('in', bot.think(s));
  }, 1000 / 30);
  try { await until(() => p.room.state.phase === 'victory', 110_000, 'victory'); } finally { clearInterval(timer); }
  expect(told.filter((x) => x.startsWith('story'))).toEqual(['story:jungle-boss', 'story:jungle-end']);
  expect(told.slice(-2)).toEqual(['playing:', 'victory:']); // the flag, between the ending and the result
  await until(() => p.rewards.length > 0);
  expect(p.rewards[0]!.reward.worldReward).toEqual({ weapon: 'spread' });
}, 120_000);
