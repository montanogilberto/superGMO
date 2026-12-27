import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Stands in for a Colyseus room: the test decides when it sends state or closes. */
class FakeRoom {
  static next = 0;
  readonly sessionId = `s${++FakeRoom.next}`;
  readonly reconnectionToken = `token-${this.sessionId}`;
  readonly reconnection = {};
  readonly connection = { isOpen: true, close: () => undefined };
  readonly state = { phase: 'lobby', players: new Map(), enemies: new Map() };
  private left: (code: number) => void = () => undefined;
  private changed: (state: unknown) => void = () => undefined;
  onMessage() { /* not used here */ }
  onDrop() { /* not used here */ }
  onReconnect() { /* not used here */ }
  onError() { /* not used here */ }
  onLeave(f: (code: number) => void) { this.left = f; }
  onStateChange(f: (state: unknown) => void) { this.changed = f; }
  leave = vi.fn(async () => { this.close(4000); });
  close(code: number) { this.left(code); }
  sendState() { this.changed(this.state); }
}
const sdk = vi.hoisted(() => ({ consume: vi.fn(), reconnect: vi.fn() }));
vi.mock('@colyseus/sdk', () => ({
  CloseCode: { CONSENTED: 4000, MAY_TRY_RECONNECT: 4010 },
  Client: class { consumeSeatReservation = sdk.consume; reconnect = sdk.reconnect; },
}));

async function load() { vi.resetModules(); return (await import('../src/net/GameSession')).session; }
const seat = {} as never;

beforeEach(() => {
  vi.useFakeTimers();
  const saved = new Map<string, string>();
  vi.stubGlobal('window', { location: { origin: 'http://test' } });
  vi.stubGlobal('document', { visibilityState: 'hidden' });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v), removeItem: (k: string) => saved.delete(k) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

it('a room that closes before its first state fails the join', async () => {
  const session = await load();
  const room = new FakeRoom();
  sdk.consume.mockResolvedValue(room);
  const result = session.join(seat).then(() => 'joined', () => 'failed');
  await vi.advanceTimersByTimeAsync(0);
  room.close(1006);
  await vi.advanceTimersByTimeAsync(0);
  expect(await Promise.race([result, Promise.resolve('waiting')])).toBe('failed');
  expect(session.active).toBe(false);
  expect(session.canRestore).toBe(false);
});

it('a room that never sends state fails the join after a while, and the next join works', async () => {
  const session = await load();
  const silent = new FakeRoom();
  sdk.consume.mockResolvedValueOnce(silent);
  const result = session.join(seat).then(() => 'joined', () => 'failed');
  await vi.advanceTimersByTimeAsync(10_000);
  expect(await Promise.race([result, Promise.resolve('waiting')])).toBe('failed');
  expect(silent.leave).toHaveBeenCalled();

  const good = new FakeRoom();
  sdk.consume.mockResolvedValueOnce(good);
  const second = session.join(seat);
  await vi.advanceTimersByTimeAsync(0);
  good.sendState();
  await second;
  silent.close(1006); // a late event of the abandoned room
  expect(session.sessionId).toBe(good.sessionId);
});

it('joining while a match is being recovered ends in the new room only', async () => {
  sessionStorage.setItem('sgmo.reconnect', 'old');
  const session = await load();
  const old = new FakeRoom();
  const fresh = new FakeRoom();
  let recover: (r: FakeRoom) => void = () => undefined;
  sdk.reconnect.mockReturnValue(new Promise((r) => { recover = r; }));
  sdk.consume.mockResolvedValue(fresh);
  void session.restore();
  const joining = session.join(seat);
  await vi.advanceTimersByTimeAsync(0);
  fresh.sendState();
  recover(old);
  await vi.advanceTimersByTimeAsync(0);
  old.sendState();
  await vi.advanceTimersByTimeAsync(0);
  fresh.sendState();
  await joining;
  expect(session.sessionId).toBe(fresh.sessionId);
  expect(old.leave).toHaveBeenCalled();
});
