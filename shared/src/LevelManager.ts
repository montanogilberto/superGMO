import type { Level, Mission } from './level.ts';
import { frontier, levelUnlocked, nextMission, type Progress } from './progress.ts';
import { levelOf, parseMission } from './worlds/index.ts';

/** Which level is being played and which one may come next. The room on the server owns one: every transition goes through here. */
export class LevelManager {
  private current: Mission;
  /** Starts where the leader left off. */
  constructor(leader: Progress) { this.current = frontier(leader); }

  get mission(): Mission { return this.current; }
  get level(): Level { return levelOf(this.current); }

  /** Takes an untrusted request. False, and nothing changes, when the level does not exist or is still locked for the leader. */
  select(raw: unknown, leader: Progress): boolean {
    const mission = parseMission(raw);
    if (!mission || !levelUnlocked(leader, mission)) return false;
    this.current = mission;
    return true;
  }

  /** Moves on after a victory. */
  advance(leader: Progress): boolean {
    const next = nextMission(this.current);
    return next !== null && this.select(next, leader);
  }
}
