import type { HazardLooks } from './hazardView';
import type { LightRig } from './lighting';
import type { Actor } from './models';
import type { Score } from './Music';
import type { BoxStyles, SceneKit } from './scenery';
import type { PaintKind } from './textures';
import type { Weather } from './weather';

/** The look and sound of one world. Each lives in its own file under `worlds/` and is downloaded only when it is played. */
export interface WorldModule {
  /** Painted before the first frame. */
  textures: readonly PaintKind[];
  light: LightRig;
  weather?: Weather;
  music: Score;
  hazards: HazardLooks;
  /** Colour of what falls from the sky. */
  strike: number;
  /** Downloads its models, before anything is made. */
  load?(): Promise<void>;
  /** A maker for every enemy the shared rules define for this world. */
  enemies: Record<string, () => Actor>;
  /** Builds ground and scenery, and returns how to dress the solid boxes. */
  build(kit: SceneKit): BoxStyles;
}
