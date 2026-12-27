import { Group, HalfFloatType, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, UnsignedByteType, WebGLRenderer, WebGLRenderTarget, ACESFilmicToneMapping } from 'three';
import {
  DT, NET, PLAYER, TICK_RATE, WEAPONS, decodeInput, encodeInput,
  enemyDef, levelOf, type Fx, type Level, type Mission, type GameState, type PickupKind, type PlayerState, type WeaponId,
} from '@sgmo/shared';
import type { settings as Settings } from '../utils/settings';
import { CameraRig } from './camera';
import { Effects } from './effects';
import { Glow, installGlowMask } from './Glow';
import { GpuTimer } from './GpuTimer';
import { graphicsFor, textureSizeFor, type Graphics } from './graphics';
import { Input } from './Input';
import { ServerClock, Track } from './interpolation';
import { hitFlash as enemyFlash, makeMarker, makePickup, type Actor } from './models';
import { loadPlayers, makePlayer } from './players';
import { Predictor } from './Predictor';
import { Sound } from './Sound';
import { WorldManager } from './WorldManager';
import type { WorldModule } from './worldModule';

/** Tangent of half the horizontal view angle, at least. */
const MIN_HALF_WIDTH = 0.37;

installGlowMask();

/** What the engine needs from the network layer. */
export interface Link { readonly state: GameState | null; readonly sessionId: string; readonly online: () => boolean; sendInput(i: ReturnType<typeof encodeInput>): void }

interface PlayerNode { actor: Actor; marker: ReturnType<typeof makeMarker>; track: Track; slot: number }
interface EnemyNode { actor: Actor; track: Track; hp: number; boss: boolean; radius: number }

/** Draws the synchronized state and turns the player's input into messages. Decides nothing about the rules. */
export class GameEngine {
  readonly input: Input;
  readonly sound: Sound;
  /** The level on screen. */
  readonly level: Level;
  readonly graphics: Graphics;
  readonly gpu: GpuTimer;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(45, 1, 0.1, 260);
  private readonly rig = new CameraRig(this.camera);
  private readonly world: WorldManager;
  private readonly fx: Effects;
  private readonly glow = new Glow();
  private readonly predictor: Predictor;
  private readonly clock = new ServerClock();
  private readonly players = new Map<string, PlayerNode>();
  private readonly enemies = new Map<string, EnemyNode>();
  private readonly pickups = new Map<string, Group>();
  private queue: { at: number; e: Fx }[] = [];
  /** Resolves when the first frame can be drawn without a pause. */
  readonly ready: Promise<void>;
  private canDraw = false;
  private frame = 0;
  private last = 0;
  private acc = 0;
  private cooldown = 0;
  private wasControlling = false;
  private readonly ray = new Raycaster();
  private readonly resize: ResizeObserver;
  private readonly host: HTMLElement;
  private readonly link: Link;

  constructor(host: HTMLElement, link: Link, quality: ReturnType<typeof Settings.get>['quality'], mission: Mission, module: WorldModule) {
    this.host = host;
    this.link = link;
    this.level = levelOf(mission);
    this.predictor = new Predictor(this.level);
    this.sound = new Sound(module.music);
    const g = this.graphics = graphicsFor(quality);
    // With a float buffer the renderer tone-maps once, after everything is drawn.
    this.renderer = new WebGLRenderer({ antialias: g.antialias, powerPreference: 'high-performance', outputBufferType: g.hdr ? HalfFloatType : UnsignedByteType });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, g.pixelRatio));
    this.renderer.info.autoReset = false; // one frame can take several passes
    this.renderer.shadowMap.enabled = g.shadowMap > 0;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    host.append(this.renderer.domElement);
    this.gpu = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
    this.fx = new Effects(this.scene, g.lamps);
    this.world = new WorldManager(this.scene, this.renderer, this.level, mission.world, module, g, {
      pulse: (h) => { if (Math.abs(h.x - this.predictor.now.x) < 16) this.sound.play('vent'); },
      land: (x, z, r) => { this.fx.explode(x, 0.3, z, r * 0.8); this.sound.play('boom'); },
    });
    this.applyGraphics();
    this.input = new Input(this.renderer.domElement);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.sound.unlock();
    addEventListener('pointerdown', this.sound.unlock);
    addEventListener('keydown', this.sound.unlock);
    if (link.state) this.onState(link.state);
    this.ready = this.compileShaders().then(() => { this.canDraw = true; });
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.loop);
  }

  /** The graphics driver takes seconds to build the shaders the first time. Done in the background, or the page would freeze on the first frame. */
  private async compileShaders(): Promise<void> {
    const { hdr, antialias } = this.graphics;
    // Every enemy of this world once, unseen, so the first one of each kind does not freeze the game.
    const cast = new Group();
    cast.visible = false;
    for (const kind of Object.keys(this.world.module.enemies)) cast.add(this.world.makeEnemy(kind).root);
    this.scene.add(cast);
    // Shaders differ depending on where they draw, so stand in for the renderer's own HDR buffer.
    const target = hdr ? new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: antialias ? 4 : 0 }) : null;
    this.renderer.setRenderTarget(target);
    const compiled = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    target?.dispose();
    await Promise.race([compiled, new Promise((r) => setTimeout(r, 10_000))]); // never keep a player waiting for ever
  }

  /** Downloads what must be ready before the first frame. */
  static async load(quality: ReturnType<typeof Settings.get>['quality'], { world }: Mission): Promise<WorldModule> {
    const [module] = await Promise.all([WorldManager.load(world, textureSizeFor(quality)), loadPlayers()]);
    return module;
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.input.dispose();
    this.sound.dispose();
    removeEventListener('pointerdown', this.sound.unlock);
    removeEventListener('keydown', this.sound.unlock);
    this.world.dispose();
    this.glow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Call after changing `graphics`. */
  applyGraphics(): void {
    this.world.apply(this.graphics); this.fx.apply(this.graphics);
    const { glow, hitFlash, hdr } = this.graphics;
    enemyFlash.strength = hitFlash.on ? hitFlash.intensity : 0;
    this.glow.strength = glow.intensity;
    if (hdr) this.renderer.setEffects(glow.on && glow.intensity > 0 ? [this.glow] : []);
  }

  private fit(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    // Upright phones get a wider lens, so two players far apart still fit across the narrow side.
    this.camera.fov = Math.max(45, (360 / Math.PI) * Math.atan(MIN_HALF_WIDTH / this.camera.aspect));
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- network in

  onState(s: GameState): void {
    const now = performance.now();
    this.clock.observe(s.tick, now);

    s.players.forEach((p, key) => {
      let node = this.players.get(key);
      if (!node) {
        const actor = makePlayer(p.slot);
        const marker = makeMarker(p.slot);
        this.scene.add(actor.root, marker.root);
        node = { actor, marker, track: new Track(), slot: p.slot };
        this.players.set(key, node);
      }
      node.track.push(s.tick, p);
      if (key !== this.link.sessionId) return;
      if (this.controlling(s, p)) this.predictor.reconcile(p, p.lastSeq, s); else this.predictor.follow(p, p.lastSeq, s);
    });
    for (const [key, node] of this.players) if (!s.players.has(key)) { this.scene.remove(node.actor.root, node.marker.root); node.actor.dispose(); this.players.delete(key); }

    s.enemies.forEach((e, key) => {
      let node = this.enemies.get(key);
      if (!node) {
        const { brain, radius } = enemyDef(e.kind);
        node = { actor: this.world.makeEnemy(e.kind), track: new Track(), hp: e.hp, boss: brain === 'boss', radius };
        this.scene.add(node.actor.root);
        this.enemies.set(key, node);
      }
      if (e.hp < node.hp) node.actor.flash();
      node.hp = e.hp;
      node.track.push(s.tick, e);
    });
    for (const [key, node] of this.enemies) if (!s.enemies.has(key)) { this.scene.remove(node.actor.root); node.actor.dispose(); this.enemies.delete(key); }

    s.pickups.forEach((p, key) => {
      if (this.pickups.has(key)) return;
      const g = makePickup(p.kind as PickupKind);
      g.position.set(p.x, p.y, p.z);
      this.scene.add(g);
      this.pickups.set(key, g);
    });
    for (const [key, g] of this.pickups) if (!s.pickups.has(key)) { this.scene.remove(g); this.pickups.delete(key); }

    const { zones } = this.level;
    this.world.setGate(s.zoneActive && s.zone < zones.length - 1 ? zones[s.zone]!.gateX : null);
    this.sound.tension = !s.zoneActive || s.phase !== 'playing' ? 0 : zones[s.zone]?.id === 'boss' ? 2 : 1;
  }

  onFx(events: Fx[]): void {
    const now = performance.now();
    const mySlot = this.me()?.slot;
    for (const e of events) {
      if (e.t === 'shot' && e.owner === mySlot) { this.fx.confirmShot(e); continue; }
      // Everything else is shown in the past, together with the interpolated entities it belongs to.
      this.queue.push({ at: now + NET.interpolationMs, e });
    }
  }

  private playFx(e: Fx): void {
    switch (e.t) {
      case 'shot': this.fx.addTracer(e); this.sound.play(e.w); break;
      case 'end': this.fx.endShot(e.id, e.x, e.y, e.z, e.hit); break;
      case 'boom': this.fx.explode(e.x, e.y, e.z, e.size); this.sound.play(e.size > 3 ? 'bigBoom' : 'boom'); break;
      case 'wave': this.fx.shockwave(e.x, e.z, e.speed, e.max); this.sound.play('wave'); break;
      case 'blast': this.world.strike(e); this.sound.play('falling'); break;
      case 'hurt': {
        for (const n of this.players.values()) if (n.slot === e.slot) n.actor.flash();
        if (e.slot === this.me()?.slot) { this.fx.shake = Math.min(1, this.fx.shake + 0.35); this.sound.play('hurt'); }
        break;
      }
      case 'pickup': this.sound.play('pickup'); break;
      case 'bonus': this.sound.play('bonus'); break;
    }
  }

  // ---------------------------------------------------------------- loop

  private me(): PlayerState | undefined { return this.link.state?.players?.get(this.link.sessionId); }
  private controlling(s: GameState, p: PlayerState): boolean { return s.phase === 'playing' && p.status === 'alive' && this.link.online(); }

  private readonly loop = (now: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const s = this.link.state;
    if (!s?.players) return;

    const me = this.me();
    const controlling = me !== undefined && this.controlling(s, me);
    if (controlling) {
      this.acc += dt;
      while (this.acc >= DT) { this.acc -= DT; this.tick(s, me); }
    } else if (this.wasControlling) { this.acc = 0; this.predictor.settle(); }
    this.wasControlling = controlling;

    while (this.queue.length && this.queue[0]!.at <= now) this.playFx(this.queue.shift()!.e);
    this.draw(s, now, dt);
  };

  /** One fixed step of the local player: read input, predict it, send it. */
  private tick(s: GameState, me: PlayerState): void {
    const i = this.input.read();
    const p = this.predictor.now;
    const aim = i.fire ? (i.mouseAim ? this.mouseAim(p.x, p.z) : this.autoAim(s, p.x, p.z)) : null;
    const wire = encodeInput({ seq: this.predictor.nextSeq(), mx: i.mx, mz: i.mz, jump: i.jump, crouch: i.crouch, fire: i.fire, aim });
    const input = decodeInput(wire)!;
    const grounded = p.grounded;
    this.predictor.apply(input, s);
    if (grounded && !p.grounded && p.vy > 0) this.sound.play('jump');
    this.link.sendInput(wire);

    this.cooldown = Math.max(0, this.cooldown - DT);
    if (!input.fire || this.cooldown > 0) return;
    const w = WEAPONS[me.weapon as WeaponId];
    this.cooldown = w.cooldown;
    this.sound.play(me.weapon as WeaponId);
    for (let k = 0; k < w.pellets; k++) {
      const a = p.facing + (w.pellets > 1 ? (k / (w.pellets - 1) - 0.5) * w.arc : 0);
      this.fx.predictShot({
        owner: me.slot, w: me.weapon as WeaponId, x: p.x + Math.cos(a) * 0.7, y: p.y + (p.crouch ? PLAYER.muzzleCrouch : PLAYER.muzzleStand), z: p.z + Math.sin(a) * 0.7,
        vx: Math.cos(a) * w.speed, vy: 0, vz: Math.sin(a) * w.speed, ttl: w.ttl,
      });
    }
  }

  private mouseAim(x: number, z: number): number {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(((this.input.pointer.x - r.left) / r.width) * 2 - 1, -((this.input.pointer.y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -1), new Vector3());
    return hit ? Math.atan2(hit.z - z, hit.x - x) : this.predictor.now.facing;
  }

  /** Keyboard and touch fire at the nearest enemy, so players can retreat while shooting. */
  private autoAim(s: GameState, x: number, z: number): number | null {
    let best: number | null = null;
    let min = 22;
    s.enemies.forEach((e) => {
      const d = Math.hypot(e.x - x, e.z - z) - enemyDef(e.kind).radius;
      if (d < min) { min = d; best = Math.atan2(e.z - z, e.x - x); }
    });
    return best;
  }

  private draw(s: GameState, now: number, dt: number): void {
    const time = now / 1000;
    const paused = s.phase === 'suspended' || s.phase === 'resuming' || !this.link.online();
    const tick = this.clock.tickAt(now) - (NET.interpolationMs / 1000) * TICK_RATE;
    const framed: { x: number; z: number }[] = [];

    this.world.spots.begin();
    s.players.forEach((p, key) => {
      const node = this.players.get(key);
      if (!node) return;
      const mine = key === this.link.sessionId;
      const pred = this.predictor.now;
      const pose = mine ? { ...this.predictor.sample(this.wasControlling ? this.acc / DT : 1, dt), facing: pred.facing } : node.track.sample(tick);
      if (!pose) return;
      const gone = p.status === 'respawning' || p.status === 'out';
      const { root } = node.actor;
      root.visible = !gone && !(p.invulnerable && Math.floor(time * 12) % 2 === 0);
      node.marker.root.visible = !gone;
      if (!gone) this.world.spots.put(pose.x, pose.y, pose.z, p.status === 'downed' ? 1.1 : 0.72);
      root.position.set(pose.x, pose.y, pose.z);
      root.rotation.y = -pose.facing;
      const airborne = mine ? !pred.grounded : !p.grounded;
      const moving = mine && this.wasControlling ? Math.abs(this.input.read().mx) + Math.abs(this.input.read().mz) > 0.1 : p.moving;
      node.actor.animate({ moving: moving && !paused, crouch: mine ? pred.crouch : p.crouch, airborne: airborne && p.status === 'alive', down: p.status === 'downed', windup: false, attack: false, time });
      node.marker.root.position.set(pose.x, Math.max(0, pose.y), pose.z);
      node.marker.arrow.position.y = (p.status === 'downed' ? 1.3 : 2.35) + Math.sin(time * 4) * 0.07;
      node.marker.revive.visible = p.status === 'downed';
      node.marker.revive.scale.setScalar(p.revive > 0 ? 0.3 + p.revive * 0.7 : 1);
      if (!gone) framed.push(pose);
    });

    let boss: { x: number } | null = null as { x: number } | null;
    s.enemies.forEach((e, key) => {
      const node = this.enemies.get(key);
      const pose = node?.track.sample(tick);
      if (!node || !pose) return;
      node.actor.root.position.set(pose.x, pose.y, pose.z);
      node.actor.root.rotation.y = -pose.facing;
      this.world.spots.put(pose.x, pose.y, pose.z, node.radius * 1.5);
      if (node.boss) boss = pose;
      node.actor.animate({ moving: e.anim === 'move' && !paused, crouch: false, airborne: false, down: false, windup: e.anim === 'windup', attack: e.anim === 'attack', time });
    });

    this.world.spots.end();

    for (const g of this.pickups.values()) { g.children[0]!.rotation.y = time * 2; g.children[0]!.position.y = 0.75 + Math.sin(time * 3 + g.position.x) * 0.1; }

    this.fx.update(dt, paused);
    this.rig.update(framed, boss, this.level.length, dt, this.fx.shake);
    this.world.update(tick, time, paused ? 0 : dt, this.rig.centerX);
    if (!this.canDraw) return;
    this.renderer.info.reset();
    this.gpu.begin();
    this.renderer.render(this.scene, this.camera);
    this.gpu.end();
  }

  /** Read-only numbers for automated tests and troubleshooting (`?debug` in the page). */
  debug() {
    const s = this.link.state!;
    const screen = (x: number, y: number, z: number) => { const v = new Vector3(x, y, z).project(this.camera); return { x: v.x, y: v.y }; };
    return {
      tick: s.tick, phase: s.phase, mission: this.level.id, me: { x: this.predictor.now.x, z: this.predictor.now.z, y: this.predictor.now.y, pending: this.predictor.unacknowledged },
      players: [...s.players.entries()].map(([key, p]) => ({ key, slot: p.slot, x: p.x, y: p.y, z: p.z, hp: p.hp, status: p.status, crouch: p.crouch, screen: screen(p.x, p.y + 1, p.z) })),
      enemies: [...s.enemies.entries()].map(([key, e]) => ({ key, kind: e.kind, x: e.x, z: e.z, hp: e.hp, anim: e.anim })), score: s.score, zone: s.zone,
      bossScreen: [...s.enemies.values()]
        .filter((e) => enemyDef(e.kind).brain === 'boss').map((e) => screen(e.x, 2, e.z))[0],
      draws: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, gpuMs: this.gpu.ms,
    };
  }
}
