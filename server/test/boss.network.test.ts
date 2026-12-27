import { expect, it } from 'vitest';
import { Bot } from './bot.ts';
import { playing, sleep, until } from './harness.ts';

it('two connected players defeat the shared boss', async () => {
  const { h, g } = await playing();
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
}, 180_000);
