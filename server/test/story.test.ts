import { describe, expect, it } from 'vitest';
import { GameState, LEVEL_SCENES, PlayerState, SCENE_GRACE, SCENE_SECONDS, STORY, TICK_RATE, VOICE_SECONDS, WORLDS, closingScenes, isVideo, levelOf, lineSeconds, openingScenes, storyLine, type TextSceneId } from '@sgmo/shared';
import { StoryDirector } from '../src/StoryDirector.ts';
import { connect, cut, env, pair, post, progressToken, sleep, until } from './harness.ts';

env.story = true;
const scene = (r: { state: { phase: string; scene: string } }) => `${r.state.phase}:${r.state.scene}`;

it('tells every world and all 50 levels, in both languages, with a speaker on every line', () => {
  const told = new Set<string>();
  for (const w of WORLDS) {
    for (const s of [...openingScenes({ world: w.id, level: 1 }), `${w.id}-boss`, ...closingScenes({ world: w.id, level: 5 })]) told.add(s);
    for (const lang of ['es', 'en'] as const) {
      expect(STORY[lang].radio[w.id]).toHaveLength(5);
      for (const level of STORY[lang].radio[w.id]) for (const talk of level) { expect(talk.length).toBeGreaterThan(0); talk.forEach(storyLine); }
    }
  }
  expect([...told].sort()).toEqual(Object.keys(STORY.es.scenes).sort());
  for (const id of told as Set<TextSceneId>) {
    const [es, en] = [STORY.es.scenes[id], STORY.en.scenes[id]];
    expect(es.lines.map((l) => storyLine(l).who)).toEqual(en.lines.map((l) => storyLine(l).who));
    const total = es.lines.reduce((sum, _, i) => sum + lineSeconds(id, i), 0);
    expect(total, `${id} is brief`).toBeLessThan(35);
  }
});

it('every line of a scene without a video has a voice, and stays until it is said', () => {
  const lines = Object.entries(STORY.es.scenes).filter(([id]) => !isVideo(id)).flatMap(([id, { lines: all }]) => all.map((_, i) => [id as TextSceneId, i] as const));
  expect(Object.keys(VOICE_SECONDS).sort()).toEqual(lines.map(([id, i]) => `${id}-${i + 1}`).sort());
  for (const [id, i] of lines) expect(lineSeconds(id, i), `${id}-${i + 1}`).toBeGreaterThan(VOICE_SECONDS[`${id}-${i + 1}`]!);
});

it('NÉBULA stays a mystery until the snow world', () => {
  for (const lang of ['es', 'en'] as const) {
    const before = ['prologue', 'team', ...['jungle', 'beach', 'city', 'desert'].flatMap((w) => [`${w}-intro`, `${w}-boss`, `${w}-end`]), 'snow-intro', 'snow-boss'] as TextSceneId[];
    const texts = [...before.map((s) => STORY[lang].scenes[s]), ...(['jungle', 'beach', 'city', 'desert', 'snow'] as const).map((w) => STORY[lang].radio[w])];
    expect(JSON.stringify(texts)).not.toMatch(/N[ÉE]BULA|"N:/i);
  }
});

async function solo(body = {}) {
  const res = await post('/api/rooms', { solo: true, ...body });
  expect(res.status).toBe(201);
  return connect(res.body);
}

it('alone, one vote skips each scene and the level starts', async () => {
  const { room } = await solo();
  for (const s of ['prologue', 'team', 'jungle-intro']) {
    await until(() => scene(room) === `story:${s}`, 5000, s);
    room.send('skip');
  }
  await until(() => room.state.phase === 'playing');
  expect(room.state.scene).toBe('');
});

it('lines advance on their own', async () => {
  const { room } = await solo();
  await until(() => room.state.line === 1, 8000);
  expect(scene(room)).toBe('story:prologue');
}, 12_000);

it('a level in the middle of a world has no scenes', async () => {
  const { room } = await solo({ progress: progressToken({ jungle: 1 }) });
  await until(() => room.state.phase === 'playing');
});

it('together, a scene is skipped only when both agree, and survives a disconnection', async () => {
  const { h, g } = await playingWithStory();
  h.room.send('skip');
  await sleep(300);
  expect(scene(g.room)).toBe('story:prologue');
  expect([...g.room.state.players.values()].filter((p) => p.skip)).toHaveLength(1);
  g.room.send('skip');
  await until(() => scene(h.room) === 'story:team' && scene(g.room) === 'story:team');
  expect([...g.room.state.players.values()].some((p) => p.skip)).toBe(false);
  cut(g.room);
  await until(() => h.room.state.phase === 'suspended');
  await until(() => scene(h.room) === 'story:team', 6000);
});

it('if the teammate leaves, the vote of the one who stays is enough', async () => {
  const { h, g } = await playingWithStory();
  h.room.send('skip');
  await sleep(150);
  void g.room.leave();
  await until(() => h.room.state.scene === 'team');
});

async function playingWithStory() {
  const { h, g } = await pair();
  h.room.send('ready', true); g.room.send('ready', true);
  await until(() => [...h.room.state.players.values()].every((p) => p.ready));
  h.room.send('start');
  await until(() => scene(h.room) === 'story:prologue' && scene(g.room) === 'story:prologue');
  return { h, g };
}

/** The level with a video at every stage. */
const LAIR = { mission: { world: 'jungle', level: 5 }, progress: progressToken({ jungle: 4 }) };
async function online(body: object) {
  const { h, g } = await pair(body);
  h.room.send('ready', true); g.room.send('ready', true);
  await until(() => [...h.room.state.players.values()].every((p) => p.ready));
  h.room.send('start');
  await until(() => h.room.state.phase === 'story' && g.room.state.phase === 'story');
  return { h, g };
}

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
    const boss = () => story.zone({ world: 'jungle', level: 5 }, 'jungle-5', 'boss');
    boss();
    story.begin();
    let ticks = 1;
    while (story.tick()) ticks++;
    expect(ticks / TICK_RATE).toBeCloseTo(SCENE_SECONDS['jungle-boss'] + SCENE_GRACE, 0);
    boss();
    expect(story.pending).toBe(false); // once per room
  });

  it('shows nothing when switched off', () => {
    const state = new GameState();
    const story = new StoryDirector(state, false);
    story.opening(null, 'bootcamp');
    expect(story.pending).toBe(false);
  });

  it('starts the lair of the Colossus and the training with their own video', async () => {
    for (const [body, id] of [[LAIR, 'jungle-5'], [{ training: true }, 'bootcamp']] as const) {
      const p = await solo(body);
      await until(() => p.room.state.phase === 'story');
      expect(p.room.state.scene).toBe(LEVEL_SCENES[id]!.start);
      expect(p.room.state.countdown).toBeGreaterThan(SCENE_SECONDS[LEVEL_SCENES[id]!.start]);
      p.room.send('skip');
      await until(() => p.room.state.phase === 'playing');
      expect(p.room.state.scene).toBe('');
      expect(p.room.state.played).toBeLessThan(10); // the clock waited
      await p.room.leave();
    }
  });

  it('needs both players to skip', async () => {
    const { h, g } = await online(LAIR);
    h.room.send('skip');
    await until(() => [...g.room.state.players.values()].filter((p) => p.skip).length === 1);
    await sleep(300);
    expect(g.room.state.phase).toBe('story');
    g.room.send('skip');
    await until(() => h.room.state.phase === 'playing' && g.room.state.phase === 'playing');
  });

  it('comes back to the video after a disconnection', async () => {
    const { h, g } = await online(LAIR);
    const left = timesLeft(h.room);
    cut(g.room);
    await until(() => h.room.state.phase === 'suspended');
    await until(() => h.room.state.phase === 'story', 6000);
    expect(h.room.state.scene).toBe('jungle-patrol');
    await sleep(100);
    expect(Math.min(...left)).toBeGreaterThan(10);
  });

  it('does not wait for a teammate who left', async () => {
    const { h, g } = await online(LAIR);
    h.room.send('skip');
    await g.room.leave();
    await until(() => h.room.state.phase === 'playing');
  });

  it('stops the match for the boss, and tells the ending before the flag', async () => {
    env.startZone = 3;
    try {
      const { CoopRoom } = await import('../src/rooms/CoopRoom.ts');
      const p = await solo(LAIR);
      await until(() => p.room.state.phase === 'playing');
      expect(p.room.state.scene).toBe(''); // began at a later zone: no arrival video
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
      for (const q of room.state.players.values()) Object.assign(q, { x: levelOf({ world: 'jungle', level: 5 }).flagX, z: 0 });
      await until(() => p.room.state.phase === 'victory');
      p.room.send('rematch');
      await until(() => p.room.state.phase === 'playing');
    } finally { env.startZone = 0; }
  });
});
