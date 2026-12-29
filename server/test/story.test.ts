import { describe, expect, it } from 'vitest';
import { GameState, JUNGLE, LEVEL_SCENES, PlayerState, SCENE_GRACE, SCENE_SECONDS, TICK_RATE } from '@sgmo/shared';
import { StoryDirector } from '../src/StoryDirector.ts';
import { connect, cut, env, pair, post, sleep, until } from './harness.ts';

env.story = true;

const solo = async (level = 'jungle') => { const res = await post('/api/rooms', { name: 'Solo', solo: true, level }); return connect(res.body); };
const online = async () => {
  const { h, g } = await pair();
  h.room.send('ready', true); g.room.send('ready', true);
  await until(() => [...h.room.state.players.values()].every((p) => p.ready));
  h.room.send('start');
  await until(() => h.room.state.phase === 'story' && g.room.state.phase === 'story');
  return { h, g };
};

/** Records the time left in every state that shows a video: none may arrive without it. */
const timesLeft = (room: Awaited<ReturnType<typeof solo>>['room']) => {
  const all: number[] = [];
  room.onStateChange((s) => { if (s.phase === 'story') all.push(s.countdown); });
  return all;
};

describe('stage videos', () => {
  it('gives up on a video that nobody finishes, a little after its end', () => {
    const state = new GameState();
    state.players.set('a', new PlayerState({ slot: 0, name: 'A' }));
    const story = new StoryDirector(state, true);
    story.show('jungle-boss');
    let ticks = 0;
    while (story.showing) { story.tick(); ticks++; }
    expect(ticks / TICK_RATE).toBeCloseTo(SCENE_SECONDS['jungle-boss'] + SCENE_GRACE, 0);
    story.show('jungle-boss');
    expect(story.showing).toBe(false); // once per room
  });

  it('shows nothing when switched off', () => {
    const state = new GameState();
    const story = new StoryDirector(state, false);
    story.show('bootcamp');
    expect(state.scene).toBe('');
  });

  it('starts each level with its own video', async () => {
    for (const level of ['jungle', 'bootcamp'] as const) {
      const p = await solo(level);
      expect(p.room.state.phase).toBe('story');
      expect(p.room.state.scene).toBe(LEVEL_SCENES[level].start);
      p.room.send('skip');
      await until(() => p.room.state.phase === 'playing');
      expect(p.room.state.scene).toBe('');
      expect(p.room.state.played).toBeLessThan(10); // the clock waited
      await p.room.leave();
    }
  });

  it('needs both players to skip', async () => {
    const { h, g } = await online();
    h.room.send('skip');
    await until(() => [...g.room.state.players.values()].filter((p) => p.skip).length === 1);
    await sleep(300);
    expect(g.room.state.phase).toBe('story');
    g.room.send('skip');
    await until(() => h.room.state.phase === 'playing' && g.room.state.phase === 'playing');
  });

  it('comes back to the video after a disconnection', async () => {
    const { h, g } = await online();
    const left = timesLeft(h.room);
    cut(g.room);
    await until(() => h.room.state.phase === 'suspended');
    await until(() => h.room.state.phase === 'story', 6000);
    expect(h.room.state.scene).toBe('jungle-patrol');
    await sleep(100);
    expect(Math.min(...left)).toBeGreaterThan(10);
  });

  it('does not wait for a teammate who left', async () => {
    const { h, g } = await online();
    h.room.send('skip');
    await g.room.leave();
    await until(() => h.room.state.phase === 'playing');
  });

  it('stops the match for the boss, and tells the ending before the result', async () => {
    env.startZone = 3;
    try {
      const { CoopRoom } = await import('../src/rooms/CoopRoom.ts');
      const p = await solo();
      expect(p.room.state.phase).toBe('playing'); // began at a later zone: no arrival video
      const { matchMaker } = await import('@colyseus/core');
      const room = matchMaker.getLocalRoomById(p.room.roomId) as InstanceType<typeof CoopRoom>;
      const left = timesLeft(p.room);
      for (const q of room.state.players.values()) q.x = 121;
      await until(() => p.room.state.phase === 'story');
      expect(p.room.state.scene).toBe('jungle-boss');
      await sleep(100);
      expect(Math.min(...left)).toBeGreaterThan(SCENE_SECONDS['jungle-boss']);
      p.room.send('skip');
      await until(() => p.room.state.phase === 'playing' && p.room.state.enemies.size > 0);
      const sim = (room as unknown as { sim: { enemies: Map<string, unknown> } }).sim;
      room.state.enemies.clear(); // the boss falls
      sim.enemies.clear();
      await until(() => p.room.state.scene === 'jungle-end');
      expect(p.room.state.phase).toBe('story');
      p.room.send('skip');
      await until(() => p.room.state.phase === 'playing'); // the flag is still to be taken
      for (const q of room.state.players.values()) Object.assign(q, { x: JUNGLE.flagX, z: 0 });
      await until(() => p.room.state.phase === 'victory');
      p.room.send('rematch');
      await until(() => p.room.state.phase === 'playing');
    } finally { env.startZone = 0; }
  });
});
