import { describe, expect, it } from 'vitest';
import { GameState, MOUNT, PLAYER, PlayerState, TICK_RATE, encodeInput, levelOf, type Fx, type GameMode, type PlayerInput } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';

const JUNGLE = levelOf({ world: 'jungle', level: 5 });
function setup(players = 2, mode: GameMode = 'side') {
  const state = new GameState();
  state.mode = mode;
  const events: Fx[] = [];
  const sim = new GameSim(state, JUNGLE, (e) => events.push(e), () => 0.5);
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  state.phase = 'playing';
  sim.start();
  let seq = 0;
  const send = (i: number, o: Partial<PlayerInput> = {}) => sim.pushInput(`p${i}`, encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o }));
  /** Runs `ticks` with player `i` doing `o`; the others stand still. */
  const act = (i: number, ticks: number, o: Partial<PlayerInput> = {}) => { for (let k = 0; k < ticks; k++) { state.players.forEach((_, key) => { const n = Number(key.slice(1)); send(n, n === i ? o : {}); }); state.tick++; sim.tick(); } };
  const p = (i: number) => state.players.get(`p${i}`)!;
  const mount = (i: number) => state.mounts.get(String(i))!;
  /** Puts player `i` beside T-Rex `m` and presses the button once. */
  const climb = (i: number, m = i) => { Object.assign(p(i), { x: mount(m).x - 1, z: mount(m).z }); act(i, 1, { ride: true }); act(i, 1); };
  return { state, sim, events, act, p, mount, climb };
}

describe('riding the T-Rex', () => {
  it('there is one per player, free, in both modes', () => {
    expect(setup(1).state.mounts.size).toBe(1);
    const { state } = setup(2, 'shoulder');
    expect([...state.mounts.values()].map((m) => m.rider)).toEqual([-1, -1]);
  });

  it('climbs on only when close, and it goes where its rider goes, faster than on foot', () => {
    const { act, p, mount, climb, events } = setup();
    act(0, 1, { ride: true });
    expect(p(0).riding).toBe(false);
    act(0, 1);
    climb(0);
    expect(p(0).riding).toBe(true);
    expect(mount(0).rider).toBe(0);
    expect(events).toContainEqual({ t: 'ride', slot: 0, on: true });
    const x = p(0).x;
    act(0, 10, { mx: 1, mz: 0 });
    expect(p(0).x - x).toBeCloseTo((PLAYER.speed * MOUNT.speedFactor * 10) / TICK_RATE, 1);
    expect(mount(0).x).toBeCloseTo(p(0).x, 5);
  });

  it('holding the button acts once', () => {
    const { act, p, mount } = setup(1);
    Object.assign(p(0), { x: mount(0).x, z: mount(0).z + 1 });
    act(0, 60, { ride: true });
    expect(p(0).riding).toBe(true);
  });

  it('jumps higher and does not crouch or lie down', () => {
    const { act, p, climb } = setup(1);
    climb(0);
    act(0, 3, { crouch: true, prone: true });
    expect([p(0).crouch, p(0).prone]).toEqual([false, false]);
    let top = 0;
    act(0, 1, { jump: true });
    for (let i = 0; i < 40; i++) { act(0, 1); top = Math.max(top, p(0).y); }
    expect(top).toBeGreaterThan(PLAYER.jumpVelocity ** 2 / (2 * PLAYER.gravity) + 0.5);
    expect(p(0).riding).toBe(true);
  });

  it('gets off to one side, inside the path, and the T-Rex waits there for anyone', () => {
    const { act, p, mount, climb } = setup();
    climb(0);
    p(0).z = -JUNGLE.halfWidth + PLAYER.radius; // against the edge: only one side is free
    act(0, 1, { ride: true });
    act(0, 40);
    expect(p(0).riding).toBe(false);
    expect(p(0).z).toBeGreaterThan(-JUNGLE.halfWidth + PLAYER.radius + 1);
    expect(p(0).y).toBe(0);
    expect(mount(0).rider).toBe(-1);
    climb(1, 0);
    expect(p(1).riding).toBe(true);
  });

  it('nobody takes a T-Rex that has a rider', () => {
    const { p, climb, mount } = setup();
    climb(0);
    climb(1, 0);
    expect(p(1).riding).toBe(false);
    expect(mount(0).rider).toBe(0);
  });

  it('landing on its back climbs on, but jumping beside it does not', () => {
    const { act, p, mount } = setup(1);
    Object.assign(p(0), { x: mount(0).x - 1.8, z: mount(0).z });
    act(0, 1, { jump: true }); act(0, 40);
    expect(p(0).riding).toBe(false);
    act(0, 1, { jump: true, mx: 0.35 }); act(0, 40, { mx: 0.35 });
    expect(p(0).riding).toBe(true);
  });

  it('getting off in mid-air drops the T-Rex to the ground', () => {
    const { act, p, mount, climb } = setup(1);
    climb(0);
    act(0, 8, { jump: true });
    act(0, 1, { ride: true });
    expect(mount(0).y).toBeGreaterThan(1);
    act(0, 15);
    expect(p(0).riding).toBe(false);
    act(0, 30);
    expect(mount(0).y).toBe(0);
  });

  it('a downed rider falls off, and one who leaves the match frees it', () => {
    const { state, sim, act, p, mount, climb } = setup();
    climb(0);
    const e = state.enemies.get(sim.spawnEnemy('grunt', p(0).x + 1, p(0).z))!;
    p(0).hp = 1;
    for (let i = 0; i < 90 && p(0).status === 'alive'; i++) act(0, 1);
    expect(e.hp).toBeGreaterThan(0);
    expect(p(0).status).toBe('downed');
    expect([p(0).riding, mount(0).rider]).toEqual([false, -1]);
    climb(1);
    state.players.delete('p1');
    sim.removePlayer('p1');
    act(0, 1);
    expect(mount(1).rider).toBe(-1);
  });

  it('shoots from the saddle', () => {
    const { act, climb, events, p } = setup(1);
    climb(0);
    act(0, 1, { fire: true, aim: 0 });
    const shot = events.find((e) => e.t === 'shot') as Extract<Fx, { t: 'shot' }>;
    expect(shot.y).toBeCloseTo(p(0).y + MOUNT.muzzle, 1);
  });

  it('a new match puts them back', () => {
    const { sim, state, climb, act, p } = setup(1);
    climb(0);
    act(0, 20, { mx: 1 });
    sim.start();
    expect(p(0).riding).toBe(false);
    expect([...state.mounts.values()].map((m) => [m.x, m.rider])).toEqual([[JUNGLE.spawnX + JUNGLE.mounts[0]!.ahead, -1]]);
  });
});
