import { ACESFilmicToneMapping, Color, DirectionalLight, Fog, HemisphereLight, PCFShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from 'three';
import { DT, MOVE, NET, TICK_RATE, characterOf, decodeInput, encodeInput, loadoutOf, placeOf, portalAt, stepMap, type Fx, type GameState, type PlaceId, type PlayerState } from '@sgmo/shared';
import type { settings as Settings } from '../utils/settings';
import type { Link } from './GameEngine';
import { graphicsFor } from './graphics';
import { Input } from './Input';
import { ServerClock, Track } from './interpolation';
import { buildMapScene, type MapScene, type MapTexts } from './mapScene';
import { makeMarker, type Actor } from './models';
import { loadMonsters } from './monster';
import { loadPlayers, makePlayer } from './players';
import { Predictor } from './Predictor';
import { Sound } from './Sound';
import { loadTrex } from './trex';
import jungle from '../worlds/jungle';

const SKY = 0xa9d3dc;
/** From the point it looks at to the camera, for a distance of 1. */
const VIEW = new Vector3(0, 0.66, 0.75).normalize();
/** Metres that fit across the screen at least, and how far the camera may back away for two players apart. */
const FRAME = { width: 17, margin: 5, near: 21, far: 58 };
/** Seconds of the opening shot, which comes down from above the islands. */
const ARRIVE = 1.6;

interface Walker { actor: Actor; marker: ReturnType<typeof makeMarker>; track: Track }

/** Draws the world map and walks the player around it. The server decides who enters which world. */
export class MapEngine {
  readonly input: Input;
  readonly sound = new Sound(jungle.music);
  /** Resolves when the first frame can be drawn without a pause. */
  readonly ready: Promise<void>;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(36, 1, 0.5, 260);
  private readonly sun = new DirectionalLight(0xffe2b8, 3.1);
  private readonly map: MapScene;
  private readonly predictor = new Predictor(null, MOVE.side, stepMap);
  private readonly clock = new ServerClock();
  private readonly walkers = new Map<string, Walker>();
  private readonly target = new Vector3();
  private distance = 0;
  /** Seconds since the first frame shown. */
  private shown = 0;
  private portal: PlaceId | null = null;
  private canDraw = false;
  private disposed = false;
  private controlled = false;
  private frame = 0;
  private last = performance.now();
  private acc = 0;
  private readonly resize: ResizeObserver;
  private readonly host: HTMLElement;
  private readonly link: Link;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(host: HTMLElement, link: Link, quality: ReturnType<typeof Settings.get>['quality'], texts: MapTexts) {
    this.host = host;
    this.link = link;
    const g = graphicsFor(quality);
    this.renderer = new WebGLRenderer({ antialias: g.antialias, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, g.pixelRatio));
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.shadowMap.enabled = g.shadowMap > 0;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    host.append(this.renderer.domElement);

    this.scene.background = new Color(SKY);
    this.scene.fog = new Fog(SKY, 48, 125);
    this.sun.castShadow = g.shadowMap > 0;
    this.sun.shadow.mapSize.set(g.shadowMap, g.shadowMap);
    Object.assign(this.sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 90 });
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun, this.sun.target, new HemisphereLight(0xe6f4ff, 0xb08a5e, 1.7));
    this.map = buildMapScene(this.scene, texts, g.shadowMap > 0);

    this.input = new Input(this.renderer.domElement);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.sound.unlock();
    addEventListener('pointerdown', this.sound.unlock);
    addEventListener('keydown', this.sound.unlock);
    if (link.state) this.onState(link.state);
    const enough = new Promise((r) => setTimeout(r, 15_000)); // never keep a player waiting for ever
    this.ready = Promise.race([this.renderer.compileAsync(this.scene, this.camera), enough]).then(() => { this.canDraw = !this.disposed; });
    this.frame = requestAnimationFrame(this.loop);
  }

  /** Downloads what must be ready before the first frame. */
  static async load(): Promise<void> { await Promise.all([loadPlayers(), loadMonsters(), loadTrex()]); }

  dispose(): void {
    this.disposed = true;
    this.canDraw = false;
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.input.dispose();
    this.sound.dispose();
    removeEventListener('pointerdown', this.sound.unlock);
    removeEventListener('keydown', this.sound.unlock);
    this.map.dispose();
    this.sun.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  onState(s: GameState): void {
    // The state changes to the level one step before the page replaces this engine: those positions are not on the map.
    if (!s.map) return;
    this.clock.observe(s.tick, performance.now());
    s.players.forEach((p, key) => {
      let node = this.walkers.get(key);
      if (!node) {
        node = { actor: makePlayer(p.slot, characterOf(p.character, p.slot)), marker: makeMarker(p.slot), track: new Track() };
        this.scene.add(node.actor.root, node.marker.root);
        this.walkers.set(key, node);
      }
      node.track.push(s.tick, p);
      if (key !== this.link.sessionId) return;
      if (this.controlling(s)) this.predictor.reconcile(p, p.lastSeq, s); else this.predictor.follow(p, p.lastSeq, s);
    });
    for (const [key, node] of this.walkers) if (!s.players.has(key)) { this.scene.remove(node.actor.root, node.marker.root); node.actor.dispose(); this.walkers.delete(key); }
  }

  /** Nothing on the map happens in an instant that isn't in the state. */
  onFx(_events: Fx[]): void { /* same interface as GameEngine */ }

  private me(): PlayerState | undefined { return this.link.state?.players?.get(this.link.sessionId); }
  private controlling(s: GameState): boolean { return s.map && s.phase === 'playing' && this.link.online(); }

  private readonly loop = (now: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const s = this.link.state;
    if (!s?.players || !s.map) return;
    const controlling = this.me() !== undefined && this.controlling(s);
    if (controlling) {
      this.acc += dt;
      while (this.acc >= DT) { this.acc -= DT; this.tick(s); }
    } else {
      if (this.controlled) { this.acc = 0; this.predictor.settle(); }
      this.input.forget();
    }
    this.controlled = controlling;
    this.draw(s, now, dt);
  };

  private tick(s: GameState): void {
    const { mx, mz, jump, ride } = this.input.read();
    this.input.taken();
    const wire = encodeInput({ seq: this.predictor.nextSeq(), mx, mz, jump, ride, crouch: false, fire: false, aim: null });
    this.predictor.apply(decodeInput(wire)!, s);
    this.link.sendInput(wire);
    const { x, z } = this.predictor.now;
    const portal = portalAt(x, z);
    if (portal && portal !== this.portal) this.sound.play('pickup');
    this.portal = portal;
  }

  private draw(s: GameState, now: number, dt: number): void {
    const time = now / 1000;
    const tick = this.clock.tickAt(now) - (NET.interpolationMs / 1000) * TICK_RATE;
    const near = new Set<PlaceId>();
    const at: { x: number; y: number; z: number }[] = [];
    s.players.forEach((p, key) => {
      const node = this.walkers.get(key);
      const mine = key === this.link.sessionId;
      const pose = mine ? { ...this.predictor.sample(this.controlled ? this.acc / DT : 1, dt), facing: this.predictor.now.facing } : node?.track.sample(tick);
      if (!node || !pose) return;
      node.actor.root.position.set(pose.x, pose.y, pose.z);
      node.actor.root.rotation.y = -pose.facing;
      const intent = mine && this.controlled ? this.input.read() : null;
      node.actor.animate({ moving: s.phase === 'playing' && (intent ? Math.hypot(intent.mx, intent.mz) > 0.1 : p.moving), crouch: false, prone: false, airborne: false, down: false, windup: false, attack: false, time, weapon: loadoutOf(p.loadout) });
      node.marker.root.position.set(pose.x, pose.y, pose.z);
      node.marker.arrow.position.y = 2.35 + Math.sin(time * 4) * 0.07;
      at.push(pose);
      const portal = portalAt(pose.x, pose.z);
      if (portal) near.add(portal);
    });
    this.map.update(time, near);
    this.follow(at, dt);
    if (this.canDraw) { this.shown += dt; this.renderer.render(this.scene, this.camera); }
  }

  /** Keeps every player in the frame, from above and in front, like looking at a model on a table. */
  private follow(at: { x: number; y: number; z: number }[], dt: number): void {
    if (at.length === 0) return;
    const mid = (k: 'x' | 'y' | 'z') => (Math.min(...at.map((p) => p[k])) + Math.max(...at.map((p) => p[k]))) / 2;
    const spread = Math.max(...at.map((p) => p.x)) - Math.min(...at.map((p) => p.x));
    const across = 2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect;
    const want = Math.min(FRAME.far, Math.max(FRAME.near, Math.max(FRAME.width, spread + FRAME.margin * 2) / across));
    const k = this.distance === 0 ? 1 : 1 - Math.exp(-4 * dt);
    this.target.lerp(new Vector3(mid('x'), mid('y') + 1, mid('z') - 1), k);
    this.distance += (want - this.distance) * k;
    const left = this.calm ? 0 : Math.max(0, 1 - this.shown / ARRIVE) ** 3;
    this.camera.position.copy(this.target).addScaledVector(VIEW, this.distance * (1 + left * 0.9));
    this.camera.lookAt(this.target);
    this.sun.target.position.copy(this.target);
    this.sun.position.copy(this.target).add(new Vector3(-16, 30, 14));
  }

  /** Read-only numbers for automated tests and troubleshooting. */
  debug() {
    const s = this.link.state!;
    const { x, y, z } = this.predictor.now;
    return {
      map: true, tick: s.tick, phase: s.phase, level: placeOf(s), me: { x, y, z, pending: this.predictor.unacknowledged }, portal: this.portal,
      players: [...s.players.entries()].map(([key, p]) => ({ key, slot: p.slot, x: p.x, y: p.y, z: p.z })), draws: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
    };
  }
}
