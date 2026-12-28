import { DT, SCENE_GRACE, SCENE_SECONDS, type GameState, type SceneId } from '@sgmo/shared';

/** Decides which video a room is watching. The match is frozen meanwhile, and goes on when both players have seen it or skip it. */
export class StoryDirector {
  private left = 0;
  /** Each video is shown once per room: playing again must not repeat the story. */
  private readonly seen = new Set<SceneId>();
  private readonly state: GameState;
  private readonly enabled: boolean;
  constructor(state: GameState, enabled: boolean) { this.state = state; this.enabled = enabled; }

  /** A video is on screen, or was interrupted by a disconnection. */
  get showing(): boolean { return this.state.scene !== ''; }

  show(scene: SceneId | null | undefined): void {
    if (!this.enabled || !scene || this.seen.has(scene)) return;
    this.seen.add(scene);
    this.state.scene = scene;
    this.left = SCENE_SECONDS[scene] + SCENE_GRACE;
    this.state.players.forEach((p) => { p.skip = false; });
  }

  /** Call when the story phase begins or goes on after a pause: browsers place the video by the time left, so both must arrive together. */
  enter(): void { this.state.countdown = this.left; }

  /** One tick of the story phase. */
  tick(): void {
    this.left = Math.max(0, this.left - DT);
    this.state.countdown = this.left;
    const players = [...this.state.players.values()];
    if (this.left === 0 || (players.length > 0 && players.every((p) => p.skip))) this.stop();
  }

  stop(): void {
    this.state.scene = '';
    this.state.countdown = 0;
    this.state.players.forEach((p) => { p.skip = false; });
  }
}
