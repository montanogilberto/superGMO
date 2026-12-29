import { BoxGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3, type Scene, type WebGLRenderer } from 'three';
import { worldIndex, type Fx, type Hazard, type Level, type WorldId } from '@sgmo/shared';
import { loadSky } from './bakedSky';
import { ContactSpots } from './contact';
import { buildFlagpole, type Flagpole } from './flagpole';
import type { Graphics } from './graphics';
import { HazardView } from './hazardView';
import { buildLighting, type Lighting } from './lighting';
import type { Actor } from './models';
import { SceneKit } from './scenery';
import { Strikes } from './Strikes';
import { loadSurfaces, Surfaces } from './surfaces';
import { buildWeather } from './weather';
import type { WorldModule } from './worldModule';

/** One entry per world. Each `import()` becomes its own file, so players only download the worlds they visit. */
const MODULES: Record<WorldId, () => Promise<{ default: WorldModule }>> = {
  jungle: () => import('../worlds/jungle'),
  beach: () => import('../worlds/beach'),
  city: () => import('../worlds/city'),
  desert: () => import('../worlds/desert'),
  snow: () => import('../worlds/snow'),
  volcano: () => import('../worlds/volcano'),
  factory: () => import('../worlds/factory'),
  ocean: () => import('../worlds/ocean'),
  alien: () => import('../worlds/alien'),
  space: () => import('../worlds/space'),
};

export interface WorldEvents { pulse(h: Extract<Hazard, { type: 'pulse' }>): void; land(x: number, z: number, r: number): void }

/** Loads worlds and puts one on stage: light, scenery, solid boxes, hazards, weather and the gate. The engine knows nothing about any world in particular. */
export class WorldManager {
  readonly module: WorldModule;
  readonly spots: ContactSpots;
  private readonly lighting: Lighting;
  private readonly surfaces: Surfaces;
  private readonly kit: SceneKit;
  private readonly hazards: HazardView;
  private readonly strikes: Strikes;
  private readonly flag: Flagpole;
  private readonly weather: ((time: number, x: number) => void) | null;
  private readonly gate = new Group();
  private readonly energy = new MeshBasicMaterial({ color: 0xff5533, transparent: true, opacity: 0.28, side: DoubleSide, depthWrite: false });

  /** Downloads a world and paints its textures. Safe to call early, to have it ready. */
  static async load(world: WorldId, textureSize: number): Promise<WorldModule> {
    const { default: module } = await MODULES[world]();
    await Promise.all([loadSurfaces(textureSize, module.textures), module.light.baked && loadSky(), module.load?.()]);
    return module;
  }

  /** `bothSides`: also dress the near side, which the classic camera looks over and must keep clear. */
  constructor(scene: Scene, renderer: WebGLRenderer, level: Level, world: WorldId, module: WorldModule, g: Graphics, bothSides: boolean, events: WorldEvents) {
    this.module = module;
    this.lighting = buildLighting(scene, renderer, g, module.light, bothSides);
    this.spots = new ContactSpots(scene, level.boxes);
    this.surfaces = new Surfaces(g.textureSize, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    // Another seed per level: the same world, not the same trees.
    this.kit = new SceneKit(scene, level, g, this.surfaces, 20261 + worldIndex(world) * 100 + Number(level.id.split('-')[1] ?? 0), bothSides);
    const styles = module.build(this.kit);
    this.kit.boxes(styles);
    this.flag = buildFlagpole(this.kit, styles.ruin);
    this.surfaces.contactMap.value = this.kit.contact.texture();
    this.hazards = new HazardView(scene, level, module.hazards, events.pulse);
    this.strikes = new Strikes(scene, module.strike, events.land);
    this.weather = module.weather ? buildWeather(scene, module.weather, g.sparse) : null;
    this.buildGate(scene, level.halfWidth);
    this.apply(g);
  }

  private buildGate(scene: Scene, hw: number): void {
    const field = new Mesh(new PlaneGeometry(hw * 2, 3), this.energy);
    field.rotation.y = Math.PI / 2;
    field.position.y = 1.5;
    this.gate.add(field);
    for (const z of [-hw, hw]) { const p = new Mesh(new BoxGeometry(0.4, 3.4, 0.4), this.kit.std(0x39424a, { metalness: 0.6 })); p.position.set(0, 1.7, z); p.castShadow = true; this.gate.add(p); }
    this.gate.visible = false;
    scene.add(this.gate);
  }

  makeEnemy(kind: string): Actor {
    const make = this.module.enemies[kind];
    if (!make) throw new Error(`this world has no model for "${kind}"`);
    return make();
  }

  strike(b: Extract<Fx, { t: 'blast' }>): void { this.strikes.add(b); }

  /** Closed at `x`, or open. */
  setGate(x: number | null): void { this.gate.visible = x !== null; if (x !== null) this.gate.position.x = x + 0.6; }

  /** Call after changing `graphics`. */
  apply(g: Graphics): void {
    this.lighting.apply(g); this.surfaces.apply(g); this.kit.apply(g);
    // Without sun shadows the spot is the only thing that ties a character to the ground.
    this.spots.strength = g.contact.on ? g.contact.intensity * (g.shadowMap > 0 && g.shadows.on ? 0.75 : 0.9) : 0;
  }

  /** `tick` is the server's clock, so hazards look the same on both screens. `dt` is 0 while the match is paused. `flagTaken`: someone has the flag. */
  update(tick: number, time: number, dt: number, x: number, flagTaken = false): void {
    this.lighting.follow(x);
    this.hazards.update(tick, time);
    this.strikes.update(dt);
    this.flag.update(time, dt, flagTaken);
    this.weather?.(time, x);
    for (const move of this.kit.moving) move(time);
    this.energy.opacity = 0.2 + Math.sin(time * 5) * 0.08;
  }

  /** Direction of the main light, for whoever needs to agree with it. */
  get sun(): Vector3 { return this.lighting.direction; }

  dispose(): void { this.lighting.dispose(); this.surfaces.dispose(); }
}
