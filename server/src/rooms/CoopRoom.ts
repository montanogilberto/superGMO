import { CloseCode, Room, ServerError, type Client } from '@colyseus/core';
import {
  BOOTCAMP, CLOSE, GameState, LEVELS_PER_WORLD, LevelManager, MAX_PLAYERS, PlayerState, TICK_RATE, DT, applyVictory, characterOf, clearedIn, emptyProgress, loadoutOf, perksOf,
  type Fx, type GameMode, type InviteMessage, type Level, type Mission, type Phase, type PlaceId, type Progress, type ProgressMessage,
} from '@sgmo/shared';
import type { GameEnv } from '../env.ts';
import type { Account } from '../identity.ts';
import type { InviteService } from '../InviteService.ts';
import type { ProgressVault } from '../ProgressVault.ts';
import type { RoomQuota } from '../RoomQuota.ts';
import { GameSim } from '../sim/GameSim.ts';
import { MapWalk } from '../sim/MapWalk.ts';
import { StoryDirector } from '../StoryDirector.ts';
import { voiceServers, voiceSignalOf, voiceStateOf } from '../voice.ts';

const TICK_MS = 1000 / TICK_RATE;
/** After a server hitch, simulate at most this much; the rest is dropped. */
const MAX_CATCHUP_TICKS = 5;

export interface RoomDeps { env: GameEnv; invites: InviteService; quota: RoomQuota; vault: ProgressVault }
/** Seat options are always written by app.ts, never by the browser: the public join routes are closed. */
interface CreateOptions { solo?: boolean; mode?: GameMode; training?: boolean; /** Begin on the world map, beside the training camp. */ map?: boolean; mission?: Mission | null; progress?: Progress }
interface JoinOptions { grant?: string; name?: string; character?: unknown; loadout?: unknown; account?: Account | null; progress?: Progress }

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
  private campaign!: LevelManager;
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
  /** Session id -> campaign progress. Each player only receives their own. */
  private readonly progress = new Map<string, Progress>();
  /** Session ids whose screen still has to show the level. */
  private readonly loading = new Set<string>();
  private closing = false;

  override onCreate(options: CreateOptions): void {
    void this.setPrivate(true);
    this.state.solo = options.solo === true;
    if (options.mode) this.state.mode = options.mode;
    this.startsOnMap = this.state.map = options.map === true;
    this.state.training = options.training === true || this.startsOnMap;
    if (this.state.solo) this.maxClients = 1;
    const leader = options.progress ?? emptyProgress();
    this.campaign = new LevelManager(leader);
    if (options.mission) this.campaign.select(options.mission, leader);
    this.sim = new GameSim(this.state, this.level, (fx) => this.fx.push(fx));
    this.walk = new MapWalk(this.state);
    this.story = new StoryDirector(this.state, this.deps.env.story);
    this.showMission();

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
    this.onMessage('rematch', () => this.playAgain());
    this.onMessage('map', () => { if (this.matchOver()) this.openMap(); });
    this.onMessage('mission', (client, raw) => {
      if (!this.isHost(client) || this.state.training || this.state.phase !== 'lobby' || !this.campaign.select(raw, this.progressOf(client.sessionId))) return;
      this.showMission();
      this.state.players.forEach((p) => { p.ready = false; }); // they had agreed to another level
    });
    this.onMessage('next', (client) => {
      if (!this.isHost(client) || this.state.training || this.state.phase !== 'victory' || !this.campaign.advance(this.progressOf(client.sessionId))) return;
      this.showMission();
      this.beginMatch();
    });
    this.onMessage('loaded', (client, id) => {
      if (this.state.phase !== 'loading' || id !== this.level.id) return;
      this.loading.delete(client.sessionId);
      if (this.loading.size === 0) this.proceed();
    });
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
    this.progress.set(client.sessionId, options.progress ?? emptyProgress());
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
      const place = this.walk.tick();
      if (place) this.enter(place);
    } else if (s.phase === 'playing') {
      const fighting = s.zoneActive;
      const { cleared } = this.sim;
      this.sim.tick();
      if (s.phase !== ('playing' as string)) this.sim.clearInputs();
      if (s.phase === ('victory' as string)) {
        this.giveRewards();
        this.story.closing(this.mission);
        this.proceed();
      } else if (!cleared && this.sim.cleared) {
        this.story.cleared(this.level.id);
        if (this.story.pending) this.proceed();
      } else if (!fighting && s.zoneActive && s.phase === 'playing') {
        this.story.zone(this.mission, this.level.id, this.level.zones[s.zone]!.id);
        if (this.story.pending) this.proceed();
      }
    } else if (s.phase === 'story') {
      if (!this.story.tick()) this.proceed();
    } else if (s.phase === 'loading') {
      s.countdown = Math.max(0, s.countdown - DT);
      if (s.countdown === 0) this.proceed(); // one slow phone can't hold the other player for ever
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
    if (phase === 'loading') this.state.countdown = this.deps.env.loadSeconds;
    if (phase === 'resuming') this.state.countdown = this.deps.env.resumeSeconds;
    if (phase === 'lobby') this.lobbySinceTick = this.state.tick;
  }

  /** After loading, a scene or a pause: tells what is left of the story, then plays or shows the result. */
  private proceed(): void {
    if (this.story.pending) { this.story.begin(); this.setPhase('story'); return; }
    this.setPhase(!this.state.map && this.sim.won ? 'victory' : 'playing');
  }

  private matchOver(): boolean { return this.state.phase === 'gameover' || this.state.phase === 'victory'; }

  private inMatch(): boolean {
    return ['loading', 'story', 'playing', 'suspended', 'resuming'].includes(this.state.phase);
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

  private openMap(): void {
    this.state.map = true;
    this.story.reset();
    this.walk.start();
    this.proceed();
  }

  /** From the map into a place. In the jungle, the host's next level there, or its last one once all are won. */
  private enter(place: PlaceId): void {
    this.state.map = false;
    this.state.training = place === 'bootcamp';
    if (place === 'jungle') {
      const host = [...this.state.players].find(([, p]) => p.host)?.[0];
      const leader = host === undefined ? emptyProgress() : this.progressOf(host);
      this.campaign.select({ world: 'jungle', level: Math.min(LEVELS_PER_WORLD, clearedIn(leader, 'jungle') + 1) }, leader);
      this.showMission();
    }
    this.beginMatch();
  }

  /** Same world, same level for everyone. Nothing moves until every screen shows it. */
  private beginMatch(): void {
    if (this.state.map) { this.openMap(); return; }
    this.sim.level = this.level;
    // Training is a race against the clock: everyone runs it with the same equipment.
    this.sim.start(this.deps.env.startZone, this.state.training ? undefined : new Map([...this.progress].map(([key, p]) => [key, perksOf(p)])));
    this.story.reset();
    if (this.state.zone === 0) this.story.opening(this.mission, this.level.id);
    this.loading.clear();
    for (const key of this.state.players.keys()) this.loading.add(key);
    this.setPhase('loading');
  }

  private get level(): Level { return this.state.training ? BOOTCAMP : this.campaign.level; }
  /** null in training. */
  private get mission(): Mission | null { return this.state.training ? null : this.campaign.mission; }

  private showMission(): void {
    const { world, level } = this.campaign.mission;
    this.state.world = world;
    this.state.level = level;
  }

  private progressOf(key: string): Progress { return this.progress.get(key) ?? emptyProgress(); }

  /** Everyone still in the match advances their own campaign and takes their own reward. */
  private giveRewards(): void {
    if (this.state.training) return;
    for (const client of this.clients) {
      const key = client.sessionId;
      if (!this.player(client)) continue;
      const { progress, reward } = applyVictory(this.progressOf(key), this.campaign.mission, this.sim.performance(key));
      this.progress.set(key, progress);
      const message: ProgressMessage = { token: this.deps.vault.seal(progress, this.accounts.get(key)?.userId ?? null), reward };
      client.send('progress', message);
    }
  }

  private playAgain(): void {
    if (!this.matchOver()) return;
    if (this.state.solo) { this.beginMatch(); return; }
    this.state.players.forEach((p) => { p.ready = false; });
    this.state.enemies.clear();
    this.state.pickups.clear();
    if (this.startsOnMap) this.state.map = this.state.training = true;
    this.setPhase('lobby');
    if (this.canInvite()) this.issueInvite();
  }

  // ---------------------------------------------------------------- players & invitations

  private player(client: Client): PlayerState | undefined { return this.state.players.get(client.sessionId); }
  private isHost(client: Client): boolean { return this.player(client)?.host === true; }

  private removePlayer(key: string): void {
    this.state.players.delete(key);
    this.accounts.delete(key);
    this.progress.delete(key);
    this.loading.delete(key);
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
