import { describe, expect, it } from 'vitest';
import { connect, host, pair, playing, post, until } from './harness.ts';

const characters = (room: { state: any }) => [...room.state.players.values()].map((p: any) => p.character);

describe('characters', () => {
  it('each player gets the one they chose, also when both choose the same', async () => {
    const res = await post('/api/rooms', { name: 'A', character: 'gilbertito' });
    const h = await connect(res.body);
    await until(() => h.invites.length > 0);
    const guest = await post('/api/invites/redeem', { invite: (h.invites[0] as { token: string }).token, character: 'gilbertito' });
    await connect(guest.body);
    await until(() => h.room.state.players.size === 2);
    expect(characters(h.room)).toEqual(['gilbertito', 'gilbertito']);
  });

  it('without a valid choice, the seats get different characters', async () => {
    const h = await host();
    const guest = await post('/api/invites/redeem', { invite: h.invite.token, character: { evil: 1 } });
    await connect(guest.body);
    await until(() => h.room.state.players.size === 2);
    expect(characters(h.room)).toEqual(['gael', 'gilbertito']);
  });

  it('the warriors can be chosen too', async () => {
    const res = await post('/api/rooms', { name: 'A', character: 'grom' });
    const h = await connect(res.body);
    await until(() => h.invites.length > 0);
    const guest = await post('/api/invites/redeem', { invite: (h.invites[0] as { token: string }).token, character: 'zul' });
    await connect(guest.body);
    await until(() => h.room.state.players.size === 2);
    expect(characters(h.room)).toEqual(['grom', 'zul']);
  });

  it('can be changed in the lobby, for oneself only', async () => {
    const { h, g } = await pair();
    g.room.send('character', 'gael');
    await until(() => characters(h.room)[1] === 'gael');
    expect(characters(h.room)).toEqual(['gael', 'gael']);
  });

  it('but not during the match', async () => {
    const { h, g } = await playing();
    g.room.send('character', 'gael');
    const { tick } = h.room.state;
    await until(() => h.room.state.tick > tick + 10);
    expect(characters(h.room)).toEqual(['gael', 'gilbertito']);
  });
});
