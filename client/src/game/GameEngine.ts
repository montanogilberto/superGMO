import { Group, HalfFloatType, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, UnsignedByteType, WebGLRenderer, ACESFilmicToneMapping } from 'three';
import {
  characterOf, DT, GRENADE, MOVE, MUZZLE_FORWARD, NET, PLAYER, TICK_RATE, decodeInput, encodeInput, sprinting, stepGrenade, weaponFor,
  enemyDef, levelOf, type Flying, type Fx, type GameMode, type GameState, type InputWire, type Level, type Mission, type PickupKind, type PlayerState, type WeaponId,
} from '@sgmo/shared';
import type { settings as Settings } from '../utils/settings';
import { CameraRig } from './camera';
import { Effects } from './effects';
import { Glow, installGlowMask } from './Glow';
import { GpuTimer } from './GpuTimer';
import { graphicsFor, textureSizeFor, type Graphics } from './graphics';
import { Input } from './Input';
import { ServerClock, Track } from './interpolation';
import { hitFlash as enemyFlash, disposeTree, makeGrenade, makeMarker, makePickup, type Actor } from './models';
import { loadPlayers, makePlayer } from './players';
import { Predictor } from './Predictor';
import { Sound } from './Sound';
import { ShoulderRig, type Target } from './shoulder';
import { gpuDone, into, warmPasses, warmShadows } from './warmup';
import { WorldManager } from './WorldManager';
import type { WorldModule } from './worldModule';

/** Tangent of half the horizontal view angle, at least. */
const MIN_HALF_WIDTH = 0.37;

installGlowMask();

/** What the engine needs from the network layer. */
export interface Link { readonly state: GameState | null; readonly sessionId: string; readonly online: () => boolean; sendInput(i: ReturnType<typeof encodeInput>): void }

interface PlayerNode { actor: Actor; marker: ReturnType<typeof makeMarker>; track: Track; slot: number }
interface EnemyNode { actor: Actor; track: Track; hp: number; boss: boolean; radius: number }

/** Kick of each shot, in radians: always up, and to a random side. */
const RECOIL: Record<WeaponId, { up: number; side: number }> = { rifle: { up: 0.0075, side: 0.004 }, spread: { up: 0.035, side: 0.01 }, laser: { up: 0.013, side: 0.004 } };
const CROUCH_RECOIL = 0.6;

interface GrenadeNode { root: Group; path: Flying; before: Flying; age: number; acc: number }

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
  private readonly mode: GameMode;
  private readonly rig = new CameraRig(this.camera);
  /** Only in `shoulder` mode. */
  private readonly shoulder: ShoulderRig | null;
  /** Enemies as drawn in the last frame. */
  private targets: Target[] = [];
  /** Inputs whose shot or reload the server has not confirmed yet: the ammunition shown by the state doesn't count them. */
  private unconfirmedShots: number[] = [];
  private reloadSeq = 0;
  private reloading = false;
  private sprint = false;
  private grenadeHeld = false;
  private readonly grenades = new Map<number, GrenadeNode>();
  /** One of my shots or grenades did damage. */
  onHit: ((hit: { head: boolean; kill: boolean }) => void) | null = null;
  private lookReady = false;
  /** Where the shoulder camera last put the light. */
  private lit = 0;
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
  private disposed = false;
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
    this.mode = (link.state?.mode as GameMode | undefined) ?? 'side';
    this.shoulder = this.mode === 'shoulder' ? new ShoulderRig(this.camera, this.level) : null;
    this.predictor = new Predictor(this.level, MOVE[this.mode]);
    this.sound = new Sound(module.music);
    const g = this.graphics = graphicsFor(quality);
    // With a float buffer the renderer tone-maps once, after everything is drawn.
    this.renderer = new WebGLRenderer({ antialias: g.antialias, powerPreference: 'high-performance', outputBufferType: g.hdr ? HalfFloatType : UnsignedByteType });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, g.pixelRatio));
    // Asking the driver for errors waits for each shader in turn, so only while developing.
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.info.autoReset = false; // one frame can take several passes
    this.renderer.shadowMap.enabled = g.shadowMap > 0;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    host.append(this.renderer.domElement);
    this.gpu = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
    this.fx = new Effects(this.scene, g.lamps);
    this.world = new WorldManager(this.scene, this.renderer, this.level, mission.world, module, g, this.shoulder !== null, {
      pulse: (h) => { if (Math.abs(h.x - this.predictor.now.x) < 16) this.sound.play('vent'); },
      land: (x, z, r) => { this.fx.explode(x, 0.3, z, r * 0.8); this.sound.play('boom'); },
    });
    this.applyGraphics();
    this.input = new Input(this.renderer.domElement, this.shoulder !== null);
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
    // Every enemy of this world once, unseen, so the first one of each kind does not freeze the game.
    const cast = new Group();
    cast.visible = false;
    for (const kind of Object.keys(this.world.module.enemies)) cast.add(this.world.makeEnemy(kind).root);
    this.scene.add(cast);
    const { hdr, antialias, shadowMap } = this.graphics;
    const passes = hdr ? warmPasses(this.renderer, this.glow.materials) : null;
    const compile = () => this.renderer.compileAsync(this.scene, this.camera);
    const scene = hdr ? into(this.renderer, antialias ? 4 : 0, compile) : compile();
    const shadows = shadowMap > 0 ? warmShadows(this.renderer, this.scene, this.camera) : null;
    const enough = new Promise((r) => setTimeout(r, 30_000)); // never keep a player waiting for ever
    await Promise.race([Promise.all([scene, shadows?.ready, passes]), enough]);
    if (this.disposed) return;
    // The first frame makes the driver do its last bit of work, so it is drawn while the loading screen still shows.
    this.paint();
    shadows?.done();
    await Promise.race([gpuDone(this.renderer.getContext() as WebGL2RenderingContext), enough]);
  }

  /** Downloads what must be ready before the first frame. */
  static async load(quality: ReturnType<typeof Settings.get>['quality'], { world }: Mission): Promise<WorldModule> {
    const [module] = await Promise.all([WorldManager.load(world, textureSizeFor(quality)), loadPlayers()]);
    return module;
  }

  dispose(): void {
    this.disposed = true;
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
    if (this.shoulder) { this.camera.updateProjectionMatrix(); return; } // it sets its own lens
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
        const actor = makePlayer(p.slot, characterOf(p.character, p.slot));
        const marker = makeMarker(p.slot);
        this.scene.add(actor.root, marker.root);
        node = { actor, marker, track: new Track(), slot: p.slot };
        this.players.set(key, node);
      }
      node.track.push(s.tick, p);
      if (key !== this.link.sessionId) return;
      if (this.shoulder) this.syncWeapon(p);
      if (this.controlling(s, p)) this.predictor.reconcile(p, p.lastSeq, s); else this.predictor.follow(p, p.lastSeq, s);
    });
    for (const [key, node] of this.players) if (!s.players.has(key)) { this.scene.remove(node.actor.root, node.marker.root); node.actor.dispose(); this.players.delete(key); }

    if (s.phase === 'victory' || s.phase === 'gameover' || s.phase === 'story') this.input.release();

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

  private syncWeapon(p: PlayerState): void {
    if (!this.lookReady) { this.lookReady = true; this.input.look.yaw = p.facing; } // also after reloading the page
    this.unconfirmedShots = this.unconfirmedShots.filter((seq) => seq > p.lastSeq);
    if (p.reload > 0 && !this.reloading) this.sound.play('reload');
    this.reloading = p.reload > 0;
  }

  onFx(events: Fx[]): void {
    const now = performance.now();
    const mySlot = this.me()?.slot;
    // Hit confirmation is felt, not seen in the world, so it doesn't wait. The pellets of one shot count as one.
    const mine = events.filter((e) => e.t === 'hit' && e.slot === mySlot) as Extract<Fx, { t: 'hit' }>[];
    if (mine.length > 0) {
      const hit = { head: mine.some((e) => e.head), kill: mine.some((e) => e.kill) };
      this.sound.play(hit.kill ? 'kill' : hit.head ? 'headshot' : 'hit');
      this.onHit?.(hit);
    }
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
      case 'grenade': this.addGrenade(e); break;
      case 'boom': if (e.id !== undefined) this.removeGrenade(e.id); this.fx.explode(e.x, e.y, e.z, e.size); this.sound.play(e.size > 3 ? 'bigBoom' : 'boom'); break;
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

  private addGrenade({ id, x, y, z, vx, vy, vz }: Extract<Fx, { t: 'grenade' }>): void {
    const root = makeGrenade();
    const path = { x, y, z, vx, vy, vz };
    root.position.set(x, y, z);
    this.scene.add(root);
    this.grenades.set(id, { root, path, before: { ...path }, age: 0, acc: 0 });
  }

  private removeGrenade(id: number): void {
    const g = this.grenades.get(id);
    if (!g) return;
    this.scene.remove(g.root);
    disposeTree(g.root);
    this.grenades.delete(id);
  }

  private updateGrenades(dt: number): void {
    for (const [id, g] of this.grenades) {
      g.age += dt;
      g.acc += dt;
      while (g.acc >= DT) { g.acc -= DT; Object.assign(g.before, g.path); stepGrenade(g.path, this.level); }
      const k = g.acc / DT;
      g.root.position.set(g.before.x + (g.path.x - g.before.x) * k, g.before.y + (g.path.y - g.before.y) * k, g.before.z + (g.path.z - g.before.z) * k);
      g.root.rotation.set(g.age * 7, 0, g.age * 9);
      this.world.spots.put(g.path.x, g.path.y, g.path.z, 0.22);
      if (g.age > GRENADE.fuse + 1) this.removeGrenade(id); // its explosion was lost with the connection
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
    this.draw(s, now, dt, controlling);
  };

  /** One fixed step of the local player: read input, predict it, send it. */
  private tick(s: GameState, me: PlayerState): void {
    const i = this.input.read();
    const p = this.predictor.now;
    const seq = this.predictor.nextSeq();
    let wire: InputWire;
    if (this.shoulder) {
      const { yaw } = this.input.look;
      const aim = this.shoulder.aim(p, i.crouch && p.grounded, this.input.look, this.targets);
      wire = encodeInput({
        // The stick and the keys are relative to the view: up is where the player looks.
        seq, mx: -i.mz * Math.cos(yaw) - i.mx * Math.sin(yaw), mz: -i.mz * Math.sin(yaw) + i.mx * Math.cos(yaw),
        jump: i.jump, crouch: i.crouch, fire: i.fire, aim: aim.yaw, pitch: aim.pitch, sprint: i.sprint, reload: i.reload, grenade: i.grenade,
      });
    } else {
      const aim = i.fire ? (i.mouseAim ? this.mouseAim(p.x, p.z) : this.autoAim(s, p.x, p.z)) : null;
      wire = encodeInput({ seq, mx: i.mx, mz: i.mz, jump: i.jump, crouch: i.crouch, fire: i.fire, aim });
    }
    const input = decodeInput(wire)!;
    const grounded = p.grounded;
    this.predictor.apply(input, s);
    if (grounded && !p.grounded && p.vy > 0) this.sound.play('jump');
    this.sprint = this.shoulder !== null && sprinting(input) && !p.crouch;
    this.link.sendInput(wire);

    if (input.grenade && !this.grenadeHeld && me.grenades > 0) this.sound.play('throw');
    this.grenadeHeld = input.grenade === true;
    this.cooldown = Math.max(0, this.cooldown - DT);
    const w = weaponFor(this.mode, me.weapon as WeaponId);
    if (this.shoulder && input.reload && me.mag < w.mag) this.reloadSeq = seq;
    if (!input.fire || this.cooldown > 0 || (this.shoulder && !this.loaded(me))) return;
    this.cooldown = w.cooldown;
    this.sound.play(me.weapon as WeaponId);
    if (this.shoulder) {
      this.unconfirmedShots.push(seq);
      const { up, side } = RECOIL[me.weapon as WeaponId];
      const k = p.crouch ? CROUCH_RECOIL : 1;
      this.input.kick(up * k, (Math.random() * 2 - 1) * side * k);
    }
    const pitch = this.shoulder ? input.pitch ?? 0 : 0;
    const flat = Math.cos(pitch);
    for (let k = 0; k < w.pellets; k++) {
      const a = p.facing + (w.pellets > 1 ? (k / (w.pellets - 1) - 0.5) * w.arc : 0);
      this.fx.predictShot({
        owner: me.slot, w: me.weapon as WeaponId, x: p.x + Math.cos(a) * MUZZLE_FORWARD, y: p.y + (p.crouch ? PLAYER.muzzleCrouch : PLAYER.muzzleStand), z: p.z + Math.sin(a) * MUZZLE_FORWARD,
        vx: Math.cos(a) * flat * w.speed, vy: Math.sin(pitch) * w.speed, vz: Math.sin(a) * flat * w.speed, ttl: w.ttl,
      });
    }
  }

  /** There are rounds left, counting the shots the server has yet to confirm. */
  private loaded(me: PlayerState): boolean {
    return me.reload === 0 && this.reloadSeq <= me.lastSeq && me.mag > this.unconfirmedShots.length;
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

  private draw(s: GameState, now: number, dt: number, controlling: boolean): void {
    const time = now / 1000;
    const paused = s.phase === 'suspended' || s.phase === 'story' || s.phase === 'resuming' || !this.link.online();
    const tick = this.clock.tickAt(now) - (NET.interpolationMs / 1000) * TICK_RATE;
    const framed: { x: number; z: number }[] = [];
    /** Who the shoulder camera follows: me or, once I am out, my teammate. */
    let subject: { pose: { x: number; y: number; z: number }; crouch: boolean } | null = null as { pose: { x: number; y: number; z: number }; crouch: boolean } | null;

    this.world.spots.begin();
    s.players.forEach((p, key) => {
      const node = this.players.get(key);
      if (!node) return;
      const mine = key === this.link.sessionId;
      const pred = this.predictor.now;
      const pose = mine ? { ...this.predictor.sample(this.wasControlling ? this.acc / DT : 1, dt), facing: this.shoulder && this.wasControlling ? this.input.look.yaw : pred.facing } : node.track.sample(tick);
      if (!pose) return;
      const gone = p.status === 'respawning' || p.status === 'out';
      const { root } = node.actor;
      root.visible = !gone && !(p.invulnerable && Math.floor(time * 12) % 2 === 0);
      node.marker.root.visible = !gone;
      if (this.shoulder) {
        if (mine) { node.marker.root.visible = false; if (this.shoulder.blocked) root.visible = false; }
        if (mine ? p.status !== 'out' : !subject) subject = { pose, crouch: mine ? pred.crouch : p.crouch };
      }
      if (!gone) this.world.spots.put(pose.x, pose.y, pose.z, p.status === 'downed' ? 1.1 : 0.72);
      root.position.set(pose.x, pose.y, pose.z);
      root.rotation.y = -pose.facing;
      const airborne = mine ? !pred.grounded : !p.grounded;
      const moving = mine && this.wasControlling ? Math.abs(this.input.read().mx) + Math.abs(this.input.read().mz) > 0.1 : p.moving;
      node.actor.animate({ moving: moving && !paused, crouch: mine ? pred.crouch : p.crouch, airborne: airborne && p.status === 'alive', down: p.status === 'downed', windup: false, attack: false, time, pitch: mine && this.shoulder ? this.input.look.pitch : 0 });
      node.marker.root.position.set(pose.x, Math.max(0, pose.y), pose.z);
      node.marker.arrow.position.y = (p.status === 'downed' ? 1.3 : 2.35) + Math.sin(time * 4) * 0.07;
      node.marker.revive.visible = p.status === 'downed';
      node.marker.revive.scale.setScalar(p.revive > 0 ? 0.3 + p.revive * 0.7 : 1);
      if (!gone) framed.push(pose);
    });

    let boss: { x: number } | null = null as { x: number } | null;
    this.input.steady(dt);
    this.targets = [];
    s.enemies.forEach((e, key) => {
      const node = this.enemies.get(key);
      const pose = node?.track.sample(tick);
      if (!node || !pose) return;
      node.actor.root.position.set(pose.x, pose.y, pose.z);
      node.actor.root.rotation.y = -pose.facing;
      this.world.spots.put(pose.x, pose.y, pose.z, node.radius * 1.5);
      if (node.boss) boss = pose;
      if (this.shoulder) this.targets.push({ kind: e.kind, x: pose.x, y: pose.y, z: pose.z, leadX: e.x - pose.x, leadY: e.y - pose.y, leadZ: e.z - pose.z });
      node.actor.animate({ moving: e.anim === 'move' && !paused, crouch: false, airborne: false, down: false, windup: e.anim === 'windup', attack: e.anim === 'attack', time });
    });

    if (!paused) this.updateGrenades(dt);
    this.world.spots.end();

    for (const g of this.pickups.values()) { g.children[0]!.rotation.y = time * 2; g.children[0]!.position.y = 0.75 + Math.sin(time * 3 + g.position.x) * 0.1; }

    this.fx.update(dt, paused);
    let light: number;
    if (this.shoulder) {
      if (subject) {
        this.shoulder.update(subject.pose, this.input.look, { crouch: subject.crouch, sprint: this.sprint && controlling }, dt, this.fx.shake);
        this.lit = subject.pose.x + Math.cos(this.input.look.yaw) * 14;
      }
      light = this.lit;
    } else {
      this.rig.update(framed, boss, this.level.length, dt, this.fx.shake);
      light = this.rig.centerX;
    }
    this.world.update(tick, time, paused ? 0 : dt, light);
    if (this.canDraw) this.paint();
  }

  private paint(): void {
    this.renderer.info.reset();
    this.gpu.begin();
    this.renderer.render(this.scene, this.camera);
    this.gpu.end();
  }

  /** Read-only numbers for automated tests and troubleshooting (`?debug` in the page). */
  debug() {
    const s = this.link.state!;
    const screen = (x: number, y: number, z: number) => { const v = new Vector3(x, y, z).project(this.camera); return { x: v.x, y: v.y }; };
    const head = (key: string) => { const v = this.players.get(key)?.actor.root.getObjectByName('Head')?.getWorldPosition(new Vector3()); return v && { height: v.y, ...screen(v.x, v.y, v.z) }; };
    return {
      tick: s.tick, phase: s.phase, mission: this.level.id, mode: this.mode, look: { ...this.input.look }, sprint: this.sprint, mag: this.me()?.mag, reload: this.me()?.reload, grenades: this.me()?.grenades, flying: this.grenades.size, me: { x: this.predictor.now.x, z: this.predictor.now.z, y: this.predictor.now.y, pending: this.predictor.unacknowledged },
      players: [...s.players.entries()].map(([key, p]) => ({ key, slot: p.slot, character: p.character, x: p.x, y: p.y, z: p.z, hp: p.hp, status: p.status, crouch: p.crouch, screen: screen(p.x, p.y + 1, p.z), head: head(key) })),
      enemies: [...s.enemies.entries()].map(([key, e]) => ({ key, kind: e.kind, x: e.x, y: e.y, z: e.z, hp: e.hp, screen: screen(e.x, e.y + enemyDef(e.kind).height * 0.55, e.z), anim: e.anim })), score: s.score, zone: s.zone,
      bossScreen: [...s.enemies.values()].filter((e) => enemyDef(e.kind).brain === 'boss').map((e) => screen(e.x, 2, e.z))[0],
      draws: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, gpuMs: this.gpu.ms,
    };
  }
}
