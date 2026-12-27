import { DT, closingScenes, lineSeconds, openingScenes, STORY, type GameState, type Mission, type SceneId } from '@sgmo/shared';

/** Plays the cutscenes of a room. The match is frozen meanwhile, and both players see the same line at the same time. */
export class StoryDirector {
  private queue: SceneId[] = [];
  private lineLeft = 0;
  /** Each scene is shown once per room: repeating a level must not repeat the story. */
  private readonly seen = new Set<SceneId>();

  constructor(private readonly state: GameState, private readonly enabled: boolean) {}

  opening(mission: Mission): void { this.cue(openingScenes(mission)); }
  closing(mission: Mission): void { this.cue(closingScenes(mission)); }
  boss({ world }: Mission): void { this.cue([`${world}-boss`]); }

  /** Something is on screen, or waits for its turn. */
  get pending(): boolean { return this.state.scene !== '' || this.queue.length > 0; }

  /** Call when the room enters the story phase; also after a pause, to go on where it was. */
  begin(): void { if (this.state.scene === '') this.next(); }

  /** One tick. False when there is nothing left to show. */
  tick(): boolean {
    if (this.everyoneSkips()) this.next();
    else if ((this.lineLeft -= DT) <= 0) {
      const scene = this.state.scene as SceneId;
      if (this.state.line + 1 < STORY.es.scenes[scene].lines.length) this.show(this.state.line + 1);
      else this.next();
    }
    return this.state.scene !== '';
  }

  /** Drops whatever was being told, for a new match. */
  reset(): void { this.queue = []; this.state.scene = ''; this.clearVotes(); }

  private cue(scenes: SceneId[]): void {
    if (!this.enabled) return;
    for (const s of scenes) if (!this.seen.has(s)) { this.seen.add(s); this.queue.push(s); }
  }

  private next(): void {
    this.clearVotes();
    this.state.scene = this.queue.shift() ?? '';
    if (this.state.scene !== '') this.show(0);
  }

  private show(line: number): void {
    this.state.line = line;
    this.lineLeft = lineSeconds(this.state.scene as SceneId, line);
  }

  private everyoneSkips(): boolean {
    const players = [...this.state.players.values()];
    return players.length > 0 && players.every((p) => p.skip);
  }
  private clearVotes(): void { this.state.players.forEach((p) => { p.skip = false; }); }
}
