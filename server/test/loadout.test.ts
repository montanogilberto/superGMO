import { describe, expect, it } from 'vitest';
import { GameState, PlayerState, TICK_RATE, WEAPONS, encodeInput, levelOf, weaponFor, type LoadoutId } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';
import { connect, pair, playing, post, progressToken, until } from './harness.ts';

const loadouts = (room: { state: any }) => [...room.state.players.values()].map((p: any) => p.loadout);

describe('starting weapon', () => {
  it('the match starts with the chosen one, or the rifle if the choice is not valid', async () => {
    for (const [sent, got] of [['heavy', 'heavy'], ['laser', 'rifle'], [{ evil: 1 }, 'rifle']]) {
      const c = await connect((await post('/api/rooms', { name: 'A', solo: true, loadout: sent })).body);
      await until(() => c.room.state.phase === 'playing');
      expect([...c.room.state.players.values()][0]).toMatchObject({ loadout: got, weapon: got, ammo: -1 });
      await c.room.leave();
    }
  });

  it('a weapon earned in the campaign comes first', async () => {
    const c = await connect((await post('/api/rooms', { solo: true, loadout: 'heavy', progress: progressToken({ jungle: 5 }) })).body);
    await until(() => c.room.state.phase === 'playing');
    expect([...c.room.state.players.values()][0]).toMatchObject({ loadout: 'heavy', weapon: 'spread' });
  });

  it('can be changed in the lobby, for oneself only', async () => {
    const { h, g } = await pair();
    g.room.send('loadout', 'heavy');
    await until(() => loadouts(h.room)[1] === 'heavy');
    expect(loadouts(h.room)).toEqual(['rifle', 'heavy']);
  });

  it('but not during the match', async () => {
    const { h, g } = await playing();
    g.room.send('loadout', 'heavy');
    const { tick } = h.room.state;
    await until(() => h.room.state.tick > tick + 10);
    expect(loadouts(h.room)).toEqual(['rifle', 'rifle']);
  });

  it.each<LoadoutId>(['rifle', 'heavy'])('a weapon found in the level runs out and gives the %s back', (loadout) => {
    const state = new GameState();
    state.mode = 'shoulder';
    const p = new PlayerState({ slot: 0, name: 'A', loadout });
    state.players.set('a', p);
    const sim = new GameSim(state, levelOf({ world: 'jungle', level: 5 }), () => {});
    sim.start();
    state.pickups.forEach((k) => { if (k.kind === 'spread' && k.x < 40) { p.x = k.x; p.y = k.y; p.z = k.z; } });
    let seq = 0;
    const step = () => { sim.pushInput('a', encodeInput({ seq: ++seq, mx: 0, mz: 0, aim: Math.PI, pitch: 0, jump: false, crouch: false, fire: true })); sim.tick(); p.hp = 100; };
    step();
    expect(p.weapon).toBe('spread');
    for (let i = 0; i < 60 * TICK_RATE && p.weapon === 'spread'; i++) step();
    expect(p).toMatchObject({ weapon: loadout, mag: weaponFor('shoulder', loadout).mag, ammo: -1 });
  });

  it('neither does clearly more damage per second than the other', () => {
    const dps = (w: LoadoutId) => WEAPONS[w].damage / WEAPONS[w].cooldown;
    expect(dps('heavy') / dps('rifle')).toBeCloseTo(1, 1);
  });
});
