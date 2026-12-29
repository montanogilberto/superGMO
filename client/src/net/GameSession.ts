import { Client, CloseCode, type Room, type SeatReservation } from '@colyseus/sdk';
import { CLOSE, type CharacterId, type Connection, type Fx, type GameState, type InputWire, type InviteMessage, type LoadoutId, type Mission, type ProgressMessage, type Reward, type VoiceServer, type VoiceSignal, type VoiceState } from '@sgmo/shared';
import { GAME_SERVER_URL } from '../utils/appEnv';
import { saveProgress } from '../utils/progress';
import { Store } from '../utils/store';
import { toView, type GameView, type PlayerView } from './view';

export type EndReason = 'left' | 'cancelled' | 'hostLeft' | 'expired' | 'lost';
export type Invite =
  | { status: 'open'; url: string; code: string; expiresAt: number }
  | { status: 'cancelled' | 'expired' | 'used' };
type GameRoom = Room<unknown, GameState>;

const TOKEN_KEY = 'sgmo.reconnect';
/** The server patches every tick; this much silence means the network is gone even if the socket looks open. */
const STALE_MS = 4000;
/** Longest wait for the first state after getting a seat. */
const FIRST_STATE_MS = 10_000;

/** The player's connection to one room: joins, survives network cuts and page reloads, exposes state. */
class GameSession {
  readonly connection = new Store<Connection>('DISCONNECTED');
  readonly view = new Store<GameView | null>(null);
  readonly invite = new Store<Invite | null>(null);
  /** Why the last session ended; cleared when a new one starts. */
  readonly ended = new Store<EndReason | null>(null);
  readonly latency = new Store(0);
  /** What this player earned in the match that just ended. */
  readonly reward = new Store<Reward | null>(null);

  onState: ((state: GameState) => void) | null = null;
  onFx: ((events: Fx[]) => void) | null = null;
  onVoiceServers: ((servers: VoiceServer[]) => void) | null = null;
  onVoiceSignal: ((signal: VoiceSignal) => void) | null = null;

  private room: GameRoom | null = null;
  private viewKey = '';
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastMessage = 0;
  private restoring: Promise<boolean> | null = null;
  private lastPlayers: PlayerView[] = [];

  get state(): GameState | null { return this.room?.state ?? null; }
  get sessionId(): string { return this.room?.sessionId ?? ''; }
  get active(): boolean { return this.room !== null; }

  async join(reservation: SeatReservation): Promise<void> {
    // A recovery still in progress would replace the new room when it finished.
    await this.restoring;
    await this.leave();
    this.connection.set('CONNECTING');
    try {
      await this.attach(await new Client(GAME_SERVER_URL).consumeSeatReservation(reservation) as unknown as GameRoom);
    } catch (e) { this.connection.set('DISCONNECTED'); throw e; }
  }

  /** There is a match to go back to, so restore() will take a moment. */
  get canRestore(): boolean { return this.room === null && sessionStorage.getItem(TOKEN_KEY) !== null; }

  /** After a page reload: returns to the same seat if the server still holds it. */
  restore(): Promise<boolean> {
    if (this.room) return Promise.resolve(true);
    this.restoring ??= this.tryRestore().finally(() => { this.restoring = null; });
    return this.restoring;
  }

  private async tryRestore(): Promise<boolean> {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) return false;
    this.connection.set('RECONNECTING');
    // The old socket may take a moment to be noticed as closed.
    for (let i = 0; i < 4; i++) {
      try {
        await this.attach(await new Client(GAME_SERVER_URL).reconnect(token) as unknown as GameRoom);
        return true;
      } catch { await new Promise((r) => setTimeout(r, 700)); }
    }
    sessionStorage.removeItem(TOKEN_KEY);
    this.connection.set('DISCONNECTED');
    return false;
  }

  private attach(room: GameRoom): Promise<void> {
    this.room = room;
    this.ended.set(null);
    this.invite.set(null);
    this.lastPlayers = [];
    this.lastMessage = performance.now();
    Object.assign(room.reconnection, { minUptime: 0, maxRetries: 120, minDelay: 250, maxDelay: 2000 });
    this.saveToken();

    room.onMessage('invite', (m: InviteMessage) => {
      this.invite.set(m.status === 'open'
        ? { status: 'open', code: m.code, url: `${m.baseUrl ?? window.location.origin}/join/${m.token}`, expiresAt: Date.now() + m.ttlMs }
        : { status: m.status });
    });
    room.onMessage('progress', (m: ProgressMessage) => { saveProgress(m.token); this.reward.set(m.reward); });
    room.onMessage('fx', (events: Fx[]) => this.onFx?.(events));
    room.onMessage('voice:servers', (servers: VoiceServer[]) => this.onVoiceServers?.(servers));
    room.onMessage('voice:signal', (signal: VoiceSignal) => this.onVoiceSignal?.(signal));
    room.onDrop(() => { this.connection.set('RECONNECTING'); this.refreshView(); });
    room.onReconnect(() => {
      this.lastMessage = performance.now();
      // The SDK stores the new token only after this listener returns; the old one no longer opens the seat.
      queueMicrotask(() => this.saveToken());
      this.connection.set('CONNECTED');
    });
    room.onError((code, message) => console.warn('[session] error', code, message));

    this.timer = setInterval(() => this.watch(), 1000);
    return new Promise((resolve, reject) => {
      let first = true;
      // Never entered: the caller reports the error, so `ended` stays untouched.
      const abort = (why: string) => {
        clearTimeout(limit);
        first = false;
        if (this.room === room) this.clear();
        reject(new Error(why));
      };
      const limit = setTimeout(() => { abort('no state from the room'); void room.leave().catch(() => undefined); }, FIRST_STATE_MS);
      room.onLeave((code) => {
        if (first) abort(`room closed before the first state (${code})`);
        else if (this.room === room) this.finish(this.reasonOf(code));
      });
      room.onStateChange((state) => {
        if (this.room !== room) return;
        this.lastMessage = performance.now();
        if (first) { first = false; clearTimeout(limit); this.connection.set('CONNECTED'); resolve(); }
        this.onState?.(state);
        this.refreshView();
      });
    });
  }

  private refreshView(): void {
    if (!this.room?.state?.players) return;
    const view = toView(this.room.state, this.room.sessionId, this.connection.get());
    if (view.phase === 'lobby' || view.phase === 'loading') this.reward.set(null);
    if (view.phase === 'lobby') this.lastPlayers = view.players;
    else {
      // Someone who left mid-match stays on the HUD as DISCONNECTED.
      for (const old of this.lastPlayers) if (!view.players.some((p) => p.slot === old.slot)) view.players.push({ ...old, connection: 'DISCONNECTED', status: 'out', hp: 0, voice: '' });
      view.players.sort((a, b) => a.slot - b.slot);
      this.lastPlayers = view.players;
    }
    const key = JSON.stringify(view);
    if (key !== this.viewKey) { this.viewKey = key; this.view.set(view); }
  }

  private watch(): void {
    const room = this.room;
    if (!room || this.connection.get() !== 'CONNECTED') return;
    if (performance.now() - this.lastMessage > STALE_MS && document.visibilityState === 'visible') {
      // A dead network can keep a socket "open" for a minute. This code makes the SDK drop it and reconnect now.
      room.connection.close(CloseCode.MAY_TRY_RECONNECT);
      return;
    }
    room.ping((ms) => { this.latency.set(ms); if (room.connection.isOpen) room.send('latency', ms); });
  }

  private saveToken(): void {
    if (this.room) sessionStorage.setItem(TOKEN_KEY, this.room.reconnectionToken);
  }

  private reasonOf(code: number): EndReason {
    if (code === CLOSE.hostCancelled) return 'cancelled';
    if (code === CLOSE.hostLeft) return 'hostLeft';
    if (code === CLOSE.sessionExpired) return 'expired';
    return code === CloseCode.CONSENTED ? 'left' : 'lost';
  }

  private finish(reason: EndReason): void {
    if (!this.room) return;
    this.clear();
    this.ended.set(reason);
  }

  private clear(): void {
    this.room = null;
    if (this.timer) clearInterval(this.timer);
    sessionStorage.removeItem(TOKEN_KEY);
    this.viewKey = '';
    this.connection.set('DISCONNECTED');
    this.invite.set(null);
    this.reward.set(null);
    this.view.set(null);
  }

  send(type: 'ready', value: boolean): void;
  send(type: 'character', value: CharacterId): void;
  send(type: 'loadout', value: LoadoutId): void;
  send(type: 'voice', value: VoiceState): void;
  send(type: 'voice:signal', value: VoiceSignal): void;
  send(type: 'mission', value: Mission): void;
  /** `value` is the id of the level on screen. */
  send(type: 'loaded', value: string): void;
  send(type: 'start' | 'rematch' | 'map' | 'next' | 'skip' | 'invite:new' | 'invite:cancel' | 'cancel'): void;
  send(type: string, value: unknown = null): void { this.room?.send(type, value); }

  sendInput(input: InputWire): void {
    if (this.room && this.connection.get() === 'CONNECTED' && this.room.connection.isOpen) this.room.send('in', input);
  }

  async leave(): Promise<void> {
    const room = this.room;
    if (!room) return;
    await Promise.race([room.leave(), new Promise((r) => setTimeout(r, 1500))]);
    if (this.room === room) this.finish('left');
  }
}

export const session = new GameSession();
