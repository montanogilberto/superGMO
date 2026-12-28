import { expect, it } from 'vitest';
import { STORY, WORLDS, closingScenes, lineSeconds, openingScenes, storyLine, type SceneId } from '@sgmo/shared';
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
  for (const id of told as Set<SceneId>) {
    const [es, en] = [STORY.es.scenes[id], STORY.en.scenes[id]];
    expect(es.lines.map((l) => storyLine(l).who)).toEqual(en.lines.map((l) => storyLine(l).who));
    const total = es.lines.reduce((sum, _, i) => sum + lineSeconds(id, i), 0);
    expect(total, `${id} is brief`).toBeLessThan(35);
  }
});

it('NÉBULA stays a mystery until the snow world', () => {
  for (const lang of ['es', 'en'] as const) {
    const before = ['prologue', 'team', ...['jungle', 'beach', 'city', 'desert'].flatMap((w) => [`${w}-intro`, `${w}-boss`, `${w}-end`]), 'snow-intro', 'snow-boss'] as SceneId[];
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
