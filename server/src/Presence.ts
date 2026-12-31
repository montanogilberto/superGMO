/** Longer than two heartbeats of the client (see client/src/net/presence.ts), so one lost request does not matter. */
export const PRESENCE_TTL_MS = 70_000;
const ID = /^[a-z0-9]{16,40}$/;
/** Nobody can fill the memory with made-up ids. */
const MAX = 20_000;

/** Who has the game open, in memory. Each open page is a random id that says nothing about the person. */
export class Presence {
  private seen = new Map<string, number>();
  private readonly now: () => number;
  constructor(now: () => number = Date.now) { this.now = now; }

  /** False when the id is not valid or there is no room for it. */
  beat(id: string): boolean {
    if (!ID.test(id)) return false;
    if (!this.seen.has(id) && this.count() >= MAX) return false;
    this.seen.set(id, this.now());
    return true;
  }
  leave(id: string): void { this.seen.delete(id); }
  count(): number {
    const oldest = this.now() - PRESENCE_TTL_MS;
    for (const [id, at] of this.seen) if (at < oldest) this.seen.delete(id);
    return this.seen.size;
  }
}
