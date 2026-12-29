import {
  DT, LEVEL_SCENES, SCENE_GRACE, SCENE_SECONDS, STORY, closingScenes, isVideo, lineSeconds, openingScenes,
  type GameState, type Mission, type SceneId, type TextSceneId, type Zone,
} from '@sgmo/shared';

/**
 * Plays the scenes of a room: videos, and cutscenes told with pictures and text. The match is frozen meanwhile.
 * In a cutscene both players see the same line at the same time. A video ends when both have seen it or skip it.
 */
export class StoryDirector {
  private queue: SceneId[] = [];
  /** Seconds left of the line or of the video on screen. */
  private left = 0;
  /** Each scene is shown once per room: repeating a level must not repeat the story. */
  private readonly seen = new Set<SceneId>();
  private readonly state: GameState;
  private readonly enabled: boolean;
  constructor(state: GameState, enabled: boolean) { this.state = state; this.enabled = enabled; }

  /** `mission`: null in training, which is not part of the campaign. `id`: the level (`Level.id`). */
  opening(mission: Mission | null, id: string): void { this.cue([...(mission ? openingScenes(mission) : []), LEVEL_SCENES[id]?.start]); }
  /** The last enemy fell; the flag is still to be taken. */
  cleared(id: string): void { this.cue([LEVEL_SCENES[id]?.end]); }
  closing(mission: Mission | null): void { this.cue(mission ? closingScenes(mission) : []); }
  /** The fight of a zone begins. */
  zone(mission: Mission | null, id: string, zone: Zone['id']): void { this.cue([LEVEL_SCENES[id]?.zones[zone], mission && zone === 'boss' ? `${mission.world}-boss` : null]); }

  /** Something is on screen, or waits for its turn. */
  get pending(): boolean { return this.state.scene !== '' || this.queue.length > 0; }

  /** Call when the room enters the story phase; also after a pause, to go on where it was. */
  begin(): void {
    if (this.state.scene === '') this.next();
    // Browsers place the video by the time left, so both must arrive together.
    else if (isVideo(this.state.scene)) this.state.countdown = this.left;
  }

  /** One tick. False when there is nothing left to show. */
  tick(): boolean {
    this.left = Math.max(0, this.left - DT);
    const { scene } = this.state;
    if (isVideo(scene)) this.state.countdown = this.left;
    if (this.everyoneSkips()) this.next();
    else if (this.left === 0) {
      if (!isVideo(scene) && this.state.line + 1 < STORY.es.scenes[scene as TextSceneId].lines.length) this.show(this.state.line + 1);
      else this.next();
    }
    return this.state.scene !== '';
  }

  /** Drops whatever was being told, for a new match. */
  reset(): void { this.queue = []; this.state.scene = ''; this.state.countdown = 0; this.clearVotes(); }

  private cue(scenes: (SceneId | null | undefined)[]): void {
    if (!this.enabled) return;
    for (const s of scenes) if (s && !this.seen.has(s)) { this.seen.add(s); this.queue.push(s); }
  }

  private next(): void {
    this.clearVotes();
    this.state.countdown = 0;
    this.state.scene = this.queue.shift() ?? '';
    if (this.state.scene !== '') this.show(0);
  }

  private show(line: number): void {
    const scene = this.state.scene as SceneId;
    this.state.line = line;
    this.left = isVideo(scene) ? SCENE_SECONDS[scene] + SCENE_GRACE : lineSeconds(scene, line);
    if (isVideo(scene)) this.state.countdown = this.left;
  }

  private everyoneSkips(): boolean {
    const players = [...this.state.players.values()];
    return players.length > 0 && players.every((p) => p.skip);
  }
  private clearVotes(): void { this.state.players.forEach((p) => { p.skip = false; }); }
}
