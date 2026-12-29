import { CloseCode, Room, ServerError, type Client } from '@colyseus/core';
import {
  CLOSE, GameState, LEVELS, LEVEL_SCENES, MAX_PLAYERS, PlayerState, TICK_RATE, DT, characterOf, loadoutOf,
  type Fx, type GameMode, type LevelId, type InviteMessage, type Phase,
} from '@sgmo/shared';
import type { GameEnv } from '../env.ts';
import type { Account } from '../identity.ts';
import type { InviteService } from '../InviteService.ts';
import type { RoomQuota } from '../RoomQuota.ts';
import { GameSim } from '../sim/GameSim.ts';
import { MapWalk } from '../sim/MapWalk.ts';
import { StoryDirector } from '../StoryDirector.ts';
import { voiceServers, voiceSignalOf, voiceStateOf } from '../voice.ts';

const TICK_MS = 1000 / TICK_RATE;
/** After a server hitch, simulate at most this much; the rest is dropped. */
const MAX_CATCHUP_TICKS = 5;

export interface RoomDeps { env: GameEnv; invites: InviteService; quota: RoomQuota }
/** Seat options are always written by app.ts, never by the browser: the public join routes are closed. */
interface CreateOptions { solo?: boolean; mode?: GameMode; level?: LevelId; /** Begin on the world map, beside `level`. */ map?: boolean }
interface JoinOptions { grant?: string; name?: string; character?: unknown; loadout?: unknown; account?: Account | null }

export function cleanName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  return raw.normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 14) || fallback;
}

/** One private session: a lobby, then a match. Owns connections and phases; GameSim owns the game. */
export class CoopRoom extends Room<{ state: GameState }> {
  /** Set once at startup (see app.ts): Colyseus builds rooms itself, so they can't be constructor arguments. */
  static deps: RoomDeps;

  override maxClients = MAX_PLAYERS;
  override maxMessagesPerSecond = 90;
  override patchRate = null;
  override seatReservationTimeout = 15;
  override state = new GameState();

  private readonly deps = CoopRoom.deps;
  private sim!: GameSim;
  private walk!: MapWalk;
  private story!: StoryDirector;
  /** Matches started from the lobby begin on the world map. */
  private startsOnMap = false;
  private fx: Fx[] = [];
  /** Code of the invitation the host is showing. */
  private openInvite: string | null = null;
  private lobbySinceTick = 0;
  /** Session id -> tick at which its reconnection window closes. */
  private readonly dropped = new Map<string, number>();
  /** Session id -> verified backend account. Server-only: user ids are never synchronized to clients. */
  private readonly accounts = new Map<string, Account>();
  private closing = false;

  override onCreate(options: CreateOptions): void {
    void this.setPrivate(true);
    this.state.solo = options.solo === true;
    if (options.mode) this.state.mode = options.mode;
    if (options.level) this.state.level = options.level;
    if (this.state.solo) this.maxClients = 1;
    this.startsOnMap = this.state.map = options.map === true;
    this.sim = this.newSim();
    this.walk = new MapWalk(this.state);
    this.story = new StoryDirector(this.state, this.deps.env.story);

    this.onMessage('in', (client, raw) => { if (this.state.phase === 'playing') (this.state.map ? this.walk : this.sim).pushInput(client.sessionId, raw); });
    this.onMessage('ready', (client, value) => {
      const p = this.player(client);
      if (p && this.state.phase === 'lobby') p.ready = value === true;
    });
    this.onMessage('character', (client, value) => {
      const p = this.player(client);
      if (p && this.state.phase === 'lobby') p.character = characterOf(value, p.slot);
    });
    this.onMessage('loadout', (client, value) => {
      const p = this.player(client);
      if (p && this.state.phase === 'lobby') p.loadout = loadoutOf(value);
    });
    this.onMessage('start', (client) => { if (this.isHost(client)) this.startMatch(); });
    this.onMessage('rematch', () => this.backToLobby());
    this.onMessage('map', () => { if (this.matchOver()) this.openMap(); });
    this.onMessage('skip', (client) => {
      const p = this.player(client);
      if (p && this.state.phase === 'story') p.skip = true;
    });
    this.onMessage('latency', (client, ms) => {
      const p = this.player(client);
      if (p && typeof ms === 'number' && Number.isFinite(ms)) p.latency = Math.max(0, Math.min(9999, Math.round(ms)));
    });
    this.onMessage('invite:new', (client) => { if (this.isHost(client) && this.canInvite()) this.issueInvite(); });
    this.onMessage('invite:cancel', (client) => { if (this.isHost(client) && this.state.phase === 'lobby') this.cancelInvite('cancelled'); });
    this.onMessage('cancel', (client) => { if (this.isHost(client)) this.close(CLOSE.hostCancelled); });
    this.onMessage('voice', (client, value) => {
      const p = this.player(client);
      if (!p || this.state.solo) return;
      const next = voiceStateOf(value);
      // Before the state says so, because the browser needs them to open the connection.
      if (next && !p.voice) client.send('voice:servers', voiceServers(this.deps.env));
      p.voice = next;
    });
    this.onMessage('voice:signal', (client, raw) => {
      const signal = voiceSignalOf(raw);
      if (!signal || !this.player(client)?.voice) return;
      // Reveals network addresses, so it only reaches someone who also turned voice on.
      for (const other of this.clients) if (other !== client && this.player(other)?.voice) other.send('voice:signal', signal);
    });
    this.onMessage('*', () => { /* unknown messages are ignored */ });

    // Own accumulator over a monotonic clock: Colyseus' fixed timestep reads `room.clock`, which
    // broadcastPatch() also advances, so sending a patch per step made the game run slow.
    let last = performance.now();
    let pending = 0;
    this.setTimestep(() => {
      const now = performance.now();
      pending = Math.min(pending + now - last, MAX_CATCHUP_TICKS * TICK_MS);
      last = now;
      while (pending >= TICK_MS && !this.closing) { pending -= TICK_MS; this.step(); }
    }, TICK_MS / 2);
  }

  override onJoin(client: Client, options: JoinOptions = {}): void {
    const { players } = this.state;
    const first = players.size === 0;
    // The first seat belongs to whoever created the room (reserved by the server in POST /api/rooms).
    // Any other seat needs the one-time grant of a valid invitation.
    if (!first) {
      if (this.state.solo || players.size >= MAX_PLAYERS || this.state.phase !== 'lobby') throw new ServerError(4400, 'ROOM_FULL');
      // The same account can't fill both seats. Checked first, so it doesn't burn the invitation.
      for (const a of this.accounts.values()) if (a.userId === options.account?.userId) throw new ServerError(4409, 'ROOM_FULL');
      if (!this.deps.invites.consume(this.roomId, options.grant)) throw new ServerError(4401, 'INVITE_INVALID');
    }
    const slot = [...players.values()].some((p) => p.slot === 0) ? 1 : 0;
    if (options.account) this.accounts.set(client.sessionId, options.account);
    players.set(client.sessionId, new PlayerState({ slot, character: characterOf(options.character, slot), loadout: loadoutOf(options.loadout), name: cleanName(options.account?.name || options.name, `Jugador ${slot + 1}`), host: first }));

    if (this.state.solo) { this.beginMatch(); return; }
    if (first) this.issueInvite();
    else { this.openInvite = null; this.sendInvite({ status: 'used' }); }
  }

  /** Unexpected disconnection: keep the seat and freeze the match. */
  override async onDrop(client: Client): Promise<void> {
    const p = this.player(client);
    if (!p || this.closing) return;
    p.connection = 'RECONNECTING';
    p.ready = false;
    p.moving = false;
    p.skip = false;
    p.voice = ''; // a reloaded page has no microphone; one that kept it says so when it returns
    const inMatch = this.inMatch();
    const seconds = inMatch ? this.deps.env.reconnectSeconds : this.deps.env.lobbyReconnectSeconds;
    this.dropped.set(client.sessionId, this.state.tick + seconds * TICK_RATE);
    if (inMatch) this.setPhase('suspended');
    try { await this.allowReconnection(client, seconds); } catch { /* window closed: onLeave runs next */ }
  }

  override onReconnect(client: Client): void {
    const p = this.player(client);
    if (!p) return;
    p.connection = 'CONNECTED';
    this.dropped.delete(client.sessionId);
    // Session id survives a page reload, but invitation details live only in the page.
    if (p.host && this.state.phase === 'lobby' && this.canInvite()) this.issueInvite();
    this.resumeIfPossible();
  }

  /** Left on purpose, or never came back. */
  override onLeave(client: Client): void {
    const p = this.player(client);
    this.dropped.delete(client.sessionId);
    if (!p || this.closing) return;
    const wasHost = p.host;

    if (this.state.phase === 'lobby') {
      if (wasHost) { this.close(CLOSE.hostLeft); return; }
      this.removePlayer(client.sessionId);
      this.state.players.forEach((q) => { q.ready = false; });
      this.issueInvite();
      return;
    }

    if (this.inMatch() && this.state.players.size > 1) {
      // The teammate may finish the mission alone.
      this.removePlayer(client.sessionId);
      this.resumeIfPossible();
    } else {
      this.removePlayer(client.sessionId);
    }
    if (wasHost) for (const q of this.state.players.values()) { q.host = true; break; }
  }

  override onDispose(): void {
    this.deps.quota.close(this.roomId);
    this.deps.invites.cancel(this.roomId);
  }

  // ---------------------------------------------------------------- phases

  private step(): void {
    const s = this.state;
    s.tick += 1;
    if (s.phase === 'playing' && s.map) {
      const level = this.walk.tick();
      if (level) this.enterWorld(level);
    } else if (s.phase === 'playing') {
      const fighting = s.zoneActive;
      const { cleared } = this.sim;
      this.sim.tick();
      if (s.phase !== ('playing' as string)) this.sim.clearInputs();
      if (!cleared && this.sim.cleared) this.story.show(this.scenes.end);
      else if (!fighting && s.zoneActive && s.phase === 'playing') this.story.show(this.scenes.zones[LEVELS[s.level as LevelId].zones[s.zone]!.id]);
      if (this.story.showing) this.proceed();
    } else if (s.phase === 'story') {
      this.story.tick();
      if (!this.story.showing) this.proceed();
    } else if (s.phase === 'suspended') {
      const ends = [...this.dropped.values()];
      s.countdown = ends.length ? Math.max(0, (Math.min(...ends) - s.tick) / TICK_RATE) : 0;
    } else if (s.phase === 'resuming') {
      s.countdown = Math.max(0, s.countdown - DT);
      if (s.countdown === 0) this.proceed();
    }

    if (this.openInvite !== null && this.deps.invites.hasExpired(this.openInvite)) this.cancelInvite('expired');
    const { lobbyMaxMinutes, sessionMaxMinutes } = this.deps.env;
    if ((s.phase === 'lobby' && s.tick - this.lobbySinceTick > lobbyMaxMinutes * 60 * TICK_RATE) || s.tick > sessionMaxMinutes * 60 * TICK_RATE) {
      this.close(CLOSE.sessionExpired);
      return;
    }

    // State first, then the tick's events, so an event never refers to something unseen.
    this.broadcastPatch();
    if (this.fx.length) { this.broadcast('fx', this.fx); this.fx = []; }
  }

  private setPhase(phase: Phase): void {
    this.state.phase = phase;
    if (phase !== 'playing') { this.sim.clearInputs(); this.walk.clearInputs(); }
    if (phase === 'resuming') this.state.countdown = this.deps.env.resumeSeconds;
    if (phase === 'lobby') this.lobbySinceTick = this.state.tick;
  }

  private matchOver(): boolean { return this.state.phase === 'gameover' || this.state.phase === 'victory'; }

  private inMatch(): boolean {
    return ['story', 'playing', 'suspended', 'resuming'].includes(this.state.phase);
  }

  private resumeIfPossible(): void {
    if (this.state.phase === 'suspended' && this.dropped.size === 0) this.setPhase('resuming');
  }

  private startMatch(): void {
    const players = [...this.state.players.values()];
    if (this.state.phase !== 'lobby' || players.length !== MAX_PLAYERS) return;
    if (!players.every((p) => p.ready && p.connection === 'CONNECTED')) return;
    this.beginMatch();
  }

  private newSim(): GameSim { return new GameSim(this.state, LEVELS[this.state.level as LevelId], (fx) => this.fx.push(fx)); }

  private openMap(): void {
    this.state.map = true;
    this.walk.start();
    this.proceed();
  }

  private enterWorld(level: LevelId): void {
    this.state.map = false;
    this.state.level = level;
    this.sim = this.newSim();
    this.beginMatch();
  }

  private beginMatch(): void {
    if (this.state.map) { this.openMap(); return; }
    this.sim.start(this.deps.env.startZone);
    if (this.state.zone === 0) this.story.show(this.scenes.start);
    this.proceed();
  }

  private get scenes() { return LEVEL_SCENES[this.state.level as LevelId]; }

  /** After starting, a video or a pause: the video still to be seen, then the match or its result. */
  private proceed(): void {
    if (this.story.showing) this.story.enter();
    this.setPhase(this.story.showing ? 'story' : !this.state.map && this.sim.won ? 'victory' : 'playing');
  }

  private backToLobby(): void {
    if (!this.matchOver()) return;
    if (this.state.solo) { this.beginMatch(); return; }
    this.state.players.forEach((p) => { p.ready = false; });
    this.state.enemies.clear();
    this.state.pickups.clear();
    this.state.map = this.startsOnMap;
    this.setPhase('lobby');
    if (this.canInvite()) this.issueInvite();
  }

  // ---------------------------------------------------------------- players & invitations

  private player(client: Client): PlayerState | undefined { return this.state.players.get(client.sessionId); }
  private isHost(client: Client): boolean { return this.player(client)?.host === true; }

  private removePlayer(key: string): void {
    this.state.players.delete(key);
    this.accounts.delete(key);
    this.sim.removePlayer(key);
    this.walk.removePlayer(key);
  }

  private canInvite(): boolean {
    return !this.state.solo && this.state.phase === 'lobby' && this.state.players.size < MAX_PLAYERS;
  }

  private issueInvite(): void {
    const { invites, env } = this.deps;
    const invite = invites.issue(this.roomId, env.inviteTtlSeconds * 1000);
    this.openInvite = invite.code;
    this.sendInvite({ status: 'open', ...invite, baseUrl: env.publicUrl });
  }

  private cancelInvite(status: 'cancelled' | 'expired'): void {
    this.openInvite = null;
    // An expired token keeps its own status in the service, so the guest reads "expired".
    if (status === 'cancelled') this.deps.invites.cancel(this.roomId);
    this.sendInvite({ status });
  }

  private sendInvite(message: InviteMessage): void {
    for (const client of this.clients) if (this.isHost(client)) client.send('invite', message);
  }

  private close(code: number): void {
    if (this.closing) return;
    this.closing = true;
    this.deps.invites.cancel(this.roomId);
    void this.disconnect(code as CloseCode);
  }
}
