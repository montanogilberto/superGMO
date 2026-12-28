import { expect, it } from 'vitest';
import { Bot } from './bot.ts';
import { playing, progressToken, sleep, until } from './harness.ts';

it('two connected players defeat the shared boss and each one is rewarded', async () => {
  const { h, g } = await playing({ progress: progressToken({ jungle: 4 }) }, { progress: progressToken({ jungle: 2 }) });
  expect([g.room.state.world, g.room.state.level]).toEqual(['jungle', 5]);
  const sides = [h.p, g].map((p) => ({ p, bot: new Bot(p.room.sessionId), seen: 0, bossSeen: false }));
  const timer = setInterval(() => {
    for (const s of sides) {
      if (s.p.room.state.phase !== 'playing') continue;
      s.bot.onFx(s.p.fx.slice(s.seen), s.p.room.state.tick);
      s.seen = s.p.fx.length;
      s.bossSeen ||= [...s.p.room.state.enemies.values()].some((e) => e.kind === 'boss');
      s.p.room.send('in', s.bot.think(s.p.room.state));
    }
  }, 1000 / 30);
  try { await until(() => ['victory', 'gameover'].includes(h.room.state.phase), 170_000, 'end of match'); } finally { clearInterval(timer); }
  await sleep(100);
  expect([h.room.state.phase, g.room.state.phase]).toEqual(['victory', 'victory']);
  expect(sides.every((s) => s.bossSeen)).toBe(true);
  expect(h.room.state.score).toBe(g.room.state.score);
  // The host completes the world. For the guest this level was still locked: experience, but no progress.
  await until(() => h.p.rewards.length > 0 && g.rewards.length > 0);
  expect(h.p.rewards[0]!.reward).toMatchObject({ firstClear: true, worldReward: { weapon: 'spread' } });
  expect(g.rewards[0]!.reward).toMatchObject({ firstClear: false, worldReward: null });
  expect(g.rewards[0]!.reward.xp).toBeGreaterThan(0);
  // The next world opens for the host, and takes both there.
  g.room.send('next');
  await sleep(150);
  expect(h.room.state.phase).toBe('victory');
  h.room.send('next');
  await until(() => [h.room, g.room].every((r) => r.state.phase === 'playing' && r.state.world === 'beach' && r.state.level === 1));
}, 180_000);
