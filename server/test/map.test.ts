import { afterEach, describe, expect, it } from 'vitest';
import { BRIDGES, GameState, MAP, PLACES, PlayerState, TICK_RATE, arrivalAt, encodeInput, gatheredAt, levelOf, mapHeight, ontoLand, portalAt, type PlaceId, type PlayerInput } from '@sgmo/shared';
import { MapWalk } from '../src/sim/MapWalk.ts';
import { connect, cut, env, pair, post, progressToken, until, type GRoom } from './harness.ts';

function setup(players = 1, place: PlaceId = 'bootcamp') {
  const state = new GameState({ training: place === 'bootcamp', world: 'jungle', map: true, solo: players === 1 });
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  const walk = new MapWalk(state);
  walk.start();
  let seq = 0;
  const step = (...inputs: Partial<PlayerInput>[]) => {
    inputs.forEach((o, i) => walk.pushInput(`p${i}`, encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o })));
    return walk.tick();
  };
  return { state, walk, step, p: (i: number) => state.players.get(`p${i}`)! };
}
type Spot = { x: number; z: number };
const towards = (from: Spot, to: Spot) => { const d = Math.hypot(to.x - from.x, to.z - from.z); return d < 0.3 ? { mx: 0, mz: 0 } : { mx: (to.x - from.x) / d, mz: (to.z - from.z) / d }; };
const ISLET = BRIDGES[0]![1];
const portalOf = (level: PlaceId) => PLACES.find((w) => w.id === level)!.portal;

describe('the land', () => {
  it('has every portal on land and clear of the scenery', () => {
    for (const w of PLACES) {
      expect(ontoLand(w.portal.x, w.portal.z)).toEqual({ x: w.portal.x, z: w.portal.z });
      for (const s of w.scenery) expect(Math.hypot(s.x - w.portal.x, s.z - w.portal.z)).toBeGreaterThan(s.r + MAP.portal);
      for (const slot of [0, 1]) { const at = arrivalAt(w.id, slot); expect(portalAt(at.x, at.z)).toBeNull(); expect(ontoLand(at.x, at.z)).toEqual({ x: at.x, z: at.z }); }
    }
  });

  it('nobody walks into the water, whichever way they push', () => {
    for (let a = 0; a < 16; a++) {
      const s = setup();
      const dir = { mx: Math.cos((a * Math.PI) / 8), mz: Math.sin((a * Math.PI) / 8) };
      for (let i = 0; i < TICK_RATE * 8; i++) s.step(dir);
      const { x, z } = s.p(0);
      const on = ontoLand(x, z);
      expect(Math.hypot(on.x - x, on.z - z)).toBeLessThan(0.01);
    }
  });

  it('bridges have no steps in them', () => {
    const [a, b] = [PLACES[0]!.island, PLACES[1]!.island];
    for (const [from, to] of [[a, ISLET], [ISLET, b]] as const) {
      let last = mapHeight(from.x, from.z);
      for (let k = 0; k <= 1; k += 0.005) { const y = mapHeight(from.x + (to.x - from.x) * k, from.z + (to.z - from.z) * k); expect(Math.abs(y - last)).toBeLessThan(0.05); last = y; }
    }
  });
});

describe('walking', () => {
  it('crosses from one world to the other, and only then opens it', () => {
    const s = setup();
    const route = [ISLET, portalOf('jungle')];
    let entered: PlaceId | null = null;
    let ticks = 0;
    for (; ticks < TICK_RATE * 20 && !entered; ticks++) {
      const p = s.p(0);
      if (route.length > 1 && Math.hypot(p.x - route[0]!.x, p.z - route[0]!.z) < 0.5) route.shift();
      const there = portalAt(p.x, p.z) === 'jungle';
      entered = s.step({ ...towards(p, route[0]!), jump: there || ticks % 4 === 0 });
    }
    expect(entered).toBe('jungle');
    expect(ticks / TICK_RATE).toBeLessThan(10);
  });

  it('waits for both players on the same portal', () => {
    const s = setup(2);
    Object.assign(s.p(0), portalOf('jungle'));
    s.step({}, {});
    expect(s.step({ jump: true }, {})).toBeNull();
    s.step({}, {});
    Object.assign(s.p(1), portalOf('bootcamp'));
    expect(s.step({ jump: true }, { jump: true })).toBeNull();
    s.step({}, {});
    Object.assign(s.p(1), portalOf('jungle'));
    expect(gatheredAt(s.state.players.values())).toBe('jungle');
    expect(s.step({}, { ride: true })).toBe('jungle'); // either of them
  });

  it('a button still held from before does not enter', () => {
    const s = setup();
    Object.assign(s.p(0), portalOf('bootcamp'));
    for (let i = 0; i < 10; i++) expect(s.step({ jump: true })).toBeNull();
    s.step({});
    expect(s.step({ jump: true })).toBe('bootcamp');
  });

  it('sending inputs faster moves nobody faster', () => {
    const s = setup();
    const from = s.p(0).x;
    for (let i = 0; i < 30; i++) { for (let k = 0; k < 5; k++) s.walk.pushInput('p0', [1000 + i * 5 + k, -100, 0, 0, null]); s.walk.tick(); }
    expect(from - s.p(0).x).toBeLessThanOrEqual(MAP.speed + 0.01);
  });
});

describe('rooms on the map', () => {
  afterEach(() => { env.startZone = 0; });

  /** Walks everyone to a portal through the network and presses the button. */
  async function enter(rooms: GRoom[], level: PlaceId) {
    const seq = rooms.map((r) => r.state.players.get(r.sessionId)!.lastSeq);
    const portal = portalOf(level);
    const timer = setInterval(() => rooms.forEach((r, i) => {
      const me = r.state.players.get(r.sessionId)!;
      const far = portal.x > ISLET.x && me.x < ISLET.x - 0.5; // by the bridge
      const { mx, mz } = towards(me, far ? ISLET : portal);
      const there = gatheredAt(r.state.players.values()) === level;
      r.send('in', [++seq[i]!, Math.round(mx * 100), Math.round(mz * 100), there && seq[i]! % 6 < 3 ? 1 : 0, null]);
    }), 1000 / TICK_RATE);
    try { await until(() => rooms.every((r) => !r.state.map), 12_000, `enter ${level}`); } finally { clearInterval(timer); }
  }

  it('solo: opens on the map, enters a world, and comes back to the map from the result', async () => {
    env.startZone = Infinity; // only the flag is left
    const { room } = await connect((await post('/api/rooms', { solo: true, map: true, progress: progressToken({ jungle: 2 }) })).body);
    await until(() => room.state.phase === 'playing');
    expect(room.state).toMatchObject({ map: true, training: true });
    room.send('map'); room.send('rematch'); // only from the result
    await enter([room], 'jungle');
    await until(() => room.state.phase === 'playing');
    expect(room.state).toMatchObject({ map: false, training: false, world: 'jungle', level: 3, zone: levelOf({ world: 'jungle', level: 3 }).zones.length }); // where they left off
    expect(room.state.pickups.size).toBeGreaterThan(0);
    room.send('map'); // not in the middle of a match
    let seq = room.state.players.get(room.sessionId)!.lastSeq;
    const timer = setInterval(() => room.send('in', [++seq, 100, 0, seq % 2, null]), 1000 / TICK_RATE);
    try { await until(() => room.state.phase === 'victory', 20_000); } finally { clearInterval(timer); }
    room.send('map');
    await until(() => room.state.map && room.state.phase === 'playing');
    expect(room.state.enemies.size + room.state.pickups.size + room.state.mounts.size).toBe(0);
    const me = room.state.players.get(room.sessionId)!;
    expect(Math.hypot(me.x - portalOf('jungle').x, me.z - portalOf('jungle').z)).toBeLessThan(4);
    expect(me).toMatchObject({ status: 'alive', flag: 0 });
    await room.leave();
  });

  it('two players: from the lobby to the map, through a lost connection, and in together', async () => {
    const { h, g } = await pair({ map: true });
    expect(h.room.state).toMatchObject({ phase: 'lobby', map: true });
    h.room.send('ready', true); g.room.send('ready', true);
    await until(() => [...h.room.state.players.values()].every((p) => p.ready));
    h.room.send('start');
    await until(() => h.room.state.phase === 'playing' && g.room.state.phase === 'playing');
    expect(g.room.state.map).toBe(true);
    cut(g.room);
    await until(() => h.room.state.phase === 'suspended');
    await until(() => h.room.state.phase === 'playing' && g.room.state.phase === 'playing');
    expect(h.room.state.map).toBe(true);
    await enter([h.room, g.room], 'bootcamp');
    expect(g.room.state).toMatchObject({ map: false, training: true });
    await until(() => g.room.state.phase === 'playing');
    await h.room.leave();
  });
});
