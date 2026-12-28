import { expect, it } from 'vitest';
import { connect, cut, pair, playing, post, progressToken, sleep, until } from './harness.ts';

const mission = (world: string, level: number) => ({ world, level });

it('creating a room at a locked level, or with altered progress, is refused', async () => {
  expect(await post('/api/rooms', { solo: true, mission: mission('beach', 1) })).toMatchObject({ status: 403, body: { error: 'LEVEL_LOCKED' } });
  expect(await post('/api/rooms', { solo: true, mission: mission('atlantis', 1) })).toMatchObject({ status: 400 });
  const token = progressToken({ jungle: 5 });
  expect(await post('/api/rooms', { progress: `${token.slice(0, -4)}AAAA` })).toMatchObject({ status: 409, body: { error: 'PROGRESS_INVALID' } });
  const res = await post('/api/rooms', { solo: true, progress: token, mission: mission('beach', 1) });
  expect(res.status).toBe(201);
  const p = await connect(res.body);
  await until(() => p.room.state.phase === 'playing');
  expect(p.room.state.world).toBe('beach');
});

it('only the host chooses the level, only among unlocked ones, and the guest sees it', async () => {
  const { h, g } = await pair({ progress: progressToken({ jungle: 5, beach: 1 }) });
  const at = () => `${g.room.state.world}-${g.room.state.level}`;
  expect(at()).toBe('beach-2'); // where the host left off
  h.room.send('ready', true); g.room.send('ready', true);
  await until(() => [...g.room.state.players.values()].every((p) => p.ready));
  g.room.send('mission', mission('jungle', 1));
  for (const bad of [mission('beach', 3), mission('city', 1), mission('jungle', 9), null, 'x']) h.room.send('mission', bad);
  await sleep(200);
  expect(at()).toBe('beach-2');
  h.room.send('mission', mission('jungle', 4));
  await until(() => at() === 'jungle-4');
  expect([...g.room.state.players.values()].some((p) => p.ready)).toBe(false);
});

it('the match waits until both screens show the level', async () => {
  const { h, g } = await pair();
  g.autoLoad = false;
  h.room.send('ready', true); g.room.send('ready', true);
  await until(() => [...h.room.state.players.values()].every((p) => p.ready));
  h.room.send('start');
  await until(() => h.room.state.phase === 'loading');
  g.room.send('loaded', 'beach-1');
  await sleep(300);
  expect(h.room.state.phase).toBe('loading');
  g.room.send('loaded', 'jungle-1');
  await until(() => h.room.state.phase === 'playing');
});

it('nobody can skip a level while playing', async () => {
  const { h } = await playing({ progress: progressToken({ jungle: 3 }) });
  h.room.send('next');
  h.room.send('mission', mission('jungle', 1));
  await sleep(200);
  expect([h.room.state.phase, h.room.state.level]).toEqual(['playing', 4]);
});

it('a player who drops while loading does not start the match without them', async () => {
  const { h, g } = await pair();
  g.autoLoad = false;
  h.room.send('ready', true); g.room.send('ready', true);
  await until(() => [...h.room.state.players.values()].every((p) => p.ready));
  h.room.send('start');
  await until(() => g.room.state.phase === 'loading');
  cut(g.room);
  await until(() => h.room.state.phase === 'suspended');
  await until(() => h.room.state.phase === 'playing', 6000);
  expect(h.room.state.players.size).toBe(2);
});
