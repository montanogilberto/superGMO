import { MAX_PLAYERS, NET, arrivalAt, decodeInput, gatheredAt, placeOf, stepMap, type GameState, type PlaceId, type PlayerInput } from '@sgmo/shared';

interface Walker { queue: PlayerInput[]; budget: number; starved: number; lastQueuedSeq: number; /** One entrance per press. */ held: boolean }

/** The world map: players walk between the islands and choose a place. Like GameSim, it knows nothing about sockets. */
export class MapWalk {
  private readonly walkers = new Map<string, Walker>();
  private readonly state: GameState;
  constructor(state: GameState) { this.state = state; }

  /** Puts everyone beside the portal of the place they come from (the camp, if it is not on the map) and clears what the match left. */
  start(): void {
    const s = this.state;
    s.enemies.clear();
    s.pickups.clear();
    s.mounts.clear();
    s.zoneActive = false;
    this.walkers.clear();
    s.players.forEach((p, key) => {
      // Held: the key that closed the last screen must not open the next level.
      this.walkers.set(key, { queue: [], budget: 0, starved: 0, lastQueuedSeq: p.lastSeq, held: true });
      Object.assign(p, {
        ...arrivalAt(placeOf(s) ?? 'bootcamp', p.slot % MAX_PLAYERS), vy: 0, facing: Math.PI / 2, crouch: false, prone: false, grounded: true, climbing: false, moving: false, riding: false,
        status: 'alive', timer: 0, revive: 0, flag: 0, meat: 0, invulnerable: false,
      });
    });
  }

  removePlayer(key: string): void { this.walkers.delete(key); }
  clearInputs(): void { for (const w of this.walkers.values()) { w.queue = []; w.budget = 0; w.starved = 0; w.held = true; } }

  /** Accepts one untrusted input message. */
  pushInput(key: string, raw: unknown): void {
    const w = this.walkers.get(key);
    const input = decodeInput(raw);
    if (!w || !input || input.seq <= w.lastQueuedSeq) return;
    w.lastQueuedSeq = input.seq;
    w.queue.push(input);
    if (w.queue.length > NET.maxQueuedInputs) w.queue.shift();
  }

  /** Advances one step. Returns the place to enter once everyone is on its portal and someone presses the button. */
  tick(): PlaceId | null {
    let pressed = false;
    this.state.players.forEach((p, key) => {
      const w = this.walkers.get(key);
      if (!w) return;
      // One step earned per tick, as in GameSim: sending inputs faster moves nobody faster.
      w.budget = Math.min(NET.maxQueuedInputs, w.budget + 1);
      if (w.queue.length === 0) {
        if (++w.starved >= NET.idleAfterTicks) { p.moving = false; w.budget = Math.max(0, w.budget - 1); }
        return;
      }
      w.starved = 0;
      while (w.budget >= 1 && w.queue.length > 0) {
        w.budget -= 1;
        const input = w.queue.shift()!;
        stepMap(p, input);
        p.lastSeq = input.seq;
        p.moving = Math.hypot(input.mx, input.mz) > 0.1;
        const press = input.jump || input.ride === true;
        if (press && !w.held) pressed = true;
        w.held = press;
      }
    });
    return pressed ? gatheredAt(this.state.players.values()) : null;
  }
}
