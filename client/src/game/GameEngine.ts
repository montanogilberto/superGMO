import { Group, HalfFloatType, PCFShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, UnsignedByteType, WebGLRenderer, ACESFilmicToneMapping } from 'three';
import { muzzleHeight,
  CAMERA, characterOf, DT, ENEMIES, GRENADE, LEVELS, MOVE, MUZZLE_FORWARD, NET, TICK_RATE, decodeInput, encodeInput, heldWeapon, sprinting, stepGrenade, weaponFor,
  type EnemyKind, type Flying, type Fx, type GameMode, type GameState, type InputWire, type MountState, type Level, type LevelId, type PickupKind, type PlayerState, type WeaponId,
} from '@sgmo/shared';
import type { settings as Settings } from '../utils/settings';
import { loadSky } from './bakedSky';
import { CameraRig } from './camera';
import { Heading } from './Heading';
import { ContactSpots } from './contact';
import { Effects } from './effects';
import { Glow, installGlowMask } from './Glow';
import { GpuTimer } from './GpuTimer';
import { graphicsFor, textureSizeFor, type Graphics } from './graphics';
import { Input } from './Input';
import { ServerClock, Track } from './interpolation';
import { buildLighting, type Lighting } from './lighting';
import { hitFlash as enemyFlash, disposeTree, makeGrenade, makeMarker, makePickup, type Actor } from './models';
import { loadMonsters, makeFoe } from './monster';
import { loadPlayers, makePlayer } from './players';
import { Predictor } from './Predictor';
import { loadTrex, makeTrex, type Trex } from './trex';
import { Sound, type Place } from './Sound';
import { ShoulderRig, type Target } from './shoulder';
import { loadSurfaces, Surfaces } from './surfaces';
import { gpuDone, into, warmPasses, warmShadows } from './warmup';
import { buildWorld, type World } from './world';

/** What the engine needs from the network layer. */
/** Tangent of half the horizontal view angle, at least. */
const MIN_HALF_WIDTH = 0.37;

installGlowMask();

export interface Link { readonly state: GameState | null; readonly sessionId: string; readonly online: () => boolean; sendInput(i: ReturnType<typeof encodeInput>): void }

interface PlayerNode { actor: Actor; marker: ReturnType<typeof makeMarker>; track: Track; slot: number }
/** `dx`, `dy`, `dz`: distance from where it should be to where it is drawn. It closes in an instant when someone climbs on or off. */
interface MountNode { actor: Trex; x: number; y: number; z: number; dx: number; dy: number; dz: number; rider: number; hp: number }
interface EnemyNode { actor: Actor; track: Track; hp: number }

/** Kick of each shot, in radians: always up, and to a random side. */
const RECOIL: Record<WeaponId, { up: number; side: number }> = { rifle: { up: 0.0075, side: 0.004 }, heavy: { up: 0.016, side: 0.006 }, spread: { up: 0.035, side: 0.01 }, laser: { up: 0.013, side: 0.004 }, cannon: { up: 0.03, side: 0.008 } };
interface Subject { pose: { x: number; y: number; z: number }; crouch: boolean; prone: boolean; riding: boolean }
const CROUCH_RECOIL = 0.6;
const PRONE_RECOIL = 0.35;

interface GrenadeNode { root: Group; path: Flying; before: Flying; age: number; acc: number }

const FIREWORKS = [0xf2b01e, 0xff5a3c, 0x5ac8ff, 0x7dff8a, 0xff8ae0];

/** Draws the synchronized state and turns the player's input into messages. Decides nothing about the rules. */
export class GameEngine {
  readonly input: Input;
  readonly sound = new Sound();
  readonly graphics: Graphics;
  readonly gpu: GpuTimer;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(45, 1, 0.1, 260);
  private readonly mode: GameMode;
  private readonly level: Level;
  private readonly rig = new CameraRig(this.camera);
  /** Only in `shoulder` mode. */
  private readonly shoulder: ShoulderRig | null;
  private readonly heading = new Heading();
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
  private readonly lighting: Lighting;
  private readonly surfaces: Surfaces;
  private readonly world: World;
  private readonly spots: ContactSpots;
  private readonly fx: Effects;
  private readonly glow = new Glow();
  private readonly predictor: Predictor;
  private readonly clock = new ServerClock();
  private readonly players = new Map<string, PlayerNode>();
  private readonly enemies = new Map<string, EnemyNode>();
  private readonly mounts = new Map<string, MountNode>();
  /** Made with the level and kept hidden until its fight, so its shaders are ready when it appears. */
  private readonly boss: Actor | null;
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
  /** Seconds until the next firework over the flag. */
  private nextFirework = 0;
  private readonly ray = new Raycaster();
  private readonly resize: ResizeObserver;
  private readonly host: HTMLElement;
  private readonly link: Link;

  constructor(host: HTMLElement, link: Link, quality: ReturnType<typeof Settings.get>['quality']) {
    this.host = host;
    this.link = link;
    this.mode = (link.state?.mode as GameMode | undefined) ?? 'side';
    this.level = LEVELS[(link.state?.level as LevelId | undefined) ?? 'jungle'];
    this.shoulder = this.mode === 'shoulder' ? new ShoulderRig(this.camera, this.level) : null;
    this.predictor = new Predictor(this.level, MOVE[this.mode]);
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
    this.lighting = buildLighting(this.scene, this.renderer, g, this.shoulder !== null);
    this.spots = new ContactSpots(this.scene, this.level.boxes);
    this.surfaces = new Surfaces(g.textureSize, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    this.world = buildWorld(this.scene, this.level, g, this.surfaces, this.shoulder !== null);
    this.fx = new Effects(this.scene, g.lamps);
    this.boss = this.level.zones.some((z) => z.waves.some((w) => w.includes('boss'))) ? makeFoe('boss') : null;
    // Never shown: it keeps the shaders of the small monsters ready.
    const standby = makeFoe('gunner').root;
    standby.visible = false;
    this.scene.add(standby);
    if (this.boss) { this.boss.root.visible = false; this.scene.add(this.boss.root); }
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
  static async load(quality: ReturnType<typeof Settings.get>['quality']): Promise<void> { await Promise.all([loadPlayers(), loadMonsters(), loadTrex(), loadSky(), loadSurfaces(textureSizeFor(quality))]); }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.input.dispose();
    this.sound.dispose();
    removeEventListener('pointerdown', this.sound.unlock);
    removeEventListener('keydown', this.sound.unlock);
    this.lighting.dispose();
    this.surfaces.dispose();
    this.glow.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  /** Call after changing `graphics`. */
  applyGraphics(): void {
    this.lighting.apply(this.graphics); this.surfaces.apply(this.graphics); this.world.apply(this.graphics); this.fx.apply(this.graphics);
    const { contact, shadowMap, shadows, glow, hitFlash, hdr } = this.graphics;
    enemyFlash.strength = hitFlash.on ? hitFlash.intensity : 0;
    this.glow.strength = glow.intensity;
    if (hdr) this.renderer.setEffects(glow.on && glow.intensity > 0 ? [this.glow] : []);
    // Without sun shadows the spot is the only thing that ties a character to the ground.
    this.spots.strength = contact.on ? contact.intensity * (shadowMap > 0 && shadows.on ? 0.75 : 0.9) : 0;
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
        node = { actor: (e.kind === 'boss' && this.boss) || makeFoe(e.kind as EnemyKind), track: new Track(), hp: e.hp };
        node.actor.root.visible = true;
        this.scene.add(node.actor.root);
        this.enemies.set(key, node);
      }
      if (e.hp < node.hp) node.actor.flash();
      node.hp = e.hp;
      node.track.push(s.tick, e);
    });
    for (const [key, node] of this.enemies) if (!s.enemies.has(key)) {
      if (node.actor === this.boss) node.actor.root.visible = false; else { this.scene.remove(node.actor.root); node.actor.dispose(); }
      this.enemies.delete(key);
    }

    s.mounts.forEach((m, key) => {
      if (this.mounts.has(key)) return;
      const actor = makeTrex();
      this.scene.add(actor.root);
      this.mounts.set(key, { actor, x: m.x, y: m.y, z: m.z, dx: 0, dy: 0, dz: 0, rider: m.rider, hp: m.hp });
    });
    s.mounts.forEach((m, key) => { const node = this.mounts.get(key)!; if (m.hp < node.hp) node.actor.flash(); node.hp = m.hp; });
    for (const [key, node] of this.mounts) if (!s.mounts.has(key)) { this.scene.remove(node.actor.root); node.actor.dispose(); this.mounts.delete(key); }

    s.pickups.forEach((p, key) => {
      if (this.pickups.has(key)) return;
      const g = makePickup(p.kind as PickupKind);
      g.position.set(p.x, p.y, p.z);
      this.scene.add(g);
      this.pickups.set(key, g);
    });
    for (const [key, g] of this.pickups) if (!s.pickups.has(key)) { this.scene.remove(g); this.pickups.delete(key); }

    const zone = this.level.zones[s.zone];
    this.world.setGate(s.zoneActive && zone && zone.finishX === undefined && s.zone < this.level.zones.length - 1 ? zone.gateX : null);
  }

  private syncWeapon(p: PlayerState): void {
    if (!this.lookReady) { this.lookReady = true; this.input.look.yaw = p.facing; this.heading.reset(p.facing); } // also after reloading the page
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
      case 'shot': this.fx.addTracer(e, e.id, e.cannon ? this.muzzleNear(e) : e.w === 'cannon' ? this.mountOf(e.owner)?.fire() : undefined); this.sound.play(e.w, this.placeOf(e)); break;
      case 'end': this.fx.endShot(e.id, e.x, e.y, e.z, e.hit); break;
      case 'grenade': this.addGrenade(e); break;
      case 'boom': if (e.id !== undefined) this.removeGrenade(e.id); this.fx.explode(e.x, e.y, e.z, e.size); this.sound.play(e.size > 3 ? 'bigBoom' : 'boom', this.placeOf(e)); break;
      case 'wave': this.fx.shockwave(e.x, e.z, e.speed, e.max); this.sound.play('wave'); break;
      case 'hurt': {
        for (const n of this.players.values()) if (n.slot === e.slot) n.actor.flash();
        if (e.slot === this.me()?.slot) { this.fx.shake = Math.min(1, this.fx.shake + 0.35); this.sound.play('hurt'); }
        break;
      }
      case 'ride': this.sound.play(e.on ? 'roar' : 'jump'); break;
      case 'mountHurt': if (e.slot === this.me()?.slot) { this.fx.shake = Math.min(1, this.fx.shake + 0.2); this.sound.play('growl'); } break;
      case 'mountDown': this.fx.burst(e.x, e.y + 0.4, e.z, 26, 4, 0x8a6b45, 0.8, 0.2); this.sound.play('dying'); break;
      case 'pickup': this.sound.play('pickup'); break;
      case 'bonus': this.sound.play(e.key === 'flag' ? 'fanfare' : 'bonus'); break;
    }
  }

  /** Where something is heard from: distance to my character, side on the screen. */
  private placeOf({ x, y, z }: { x: number; y: number; z: number }): Place {
    const me = this.predictor.now;
    const [dx, dy, dz] = [x - me.x, y - me.y, z - me.z];
    const distance = Math.hypot(dx, dy, dz);
    const right = this.camera.matrixWorld.elements; // its first column
    return { distance, pan: (dx * right[0]! + dy * right[1]! + dz * right[2]!) / Math.max(distance, 4) };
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
      this.spots.put(g.path.x, g.path.y, g.path.z, 0.22);
      if (g.age > GRENADE.fuse + 1) this.removeGrenade(id); // its explosion was lost with the connection
    }
  }

  // ---------------------------------------------------------------- loop

  private me(): PlayerState | undefined { return this.link.state?.players?.get(this.link.sessionId); }
  private controlling(s: GameState, p: PlayerState): boolean { return s.phase === 'playing' && p.status === 'alive' && p.flag === 0 && this.link.online(); }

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
    if (!controlling) this.input.forget();
    this.wasControlling = controlling;
    if (me && me.status !== 'alive') this.input.getUp(); // comes back on his feet
    if (me?.riding) this.input.getUp(); // nor lies down on getting off

    while (this.queue.length && this.queue[0]!.at <= now) this.playFx(this.queue.shift()!.e);
    this.draw(s, now, dt, controlling);
  };

  /** One fixed step of the local player: read input, predict it, send it. */
  private tick(s: GameState, me: PlayerState): void {
    const i = this.input.read();
    this.input.taken();
    const p = this.predictor.now;
    const seq = this.predictor.nextSeq();
    let wire: InputWire;
    if (this.shoulder) {
      const { yaw } = this.input.look;
      const aim = this.shoulder.aim(p, muzzleHeight({ crouch: i.crouch && p.grounded, prone: i.prone && p.grounded, riding: p.riding }), this.input.look, this.targets);
      // The stick and the keys are relative to the view: up is where the player looks.
      const mx = -i.mz * Math.cos(yaw) - i.mx * Math.sin(yaw);
      const mz = -i.mz * Math.sin(yaw) + i.mx * Math.cos(yaw);
      const facing = this.heading.next(aim.yaw, Math.hypot(mx, mz) > 0.1 ? Math.atan2(mz, mx) : null, i.fire || i.grenade, DT);
      wire = encodeInput({
        seq, mx, mz,
        jump: i.jump, crouch: i.crouch, fire: i.fire, aim: facing, pitch: aim.pitch, sprint: i.sprint, reload: i.reload, grenade: i.grenade, prone: i.prone, ride: i.ride,
      });
    } else {
      const aim = i.fire ? (i.mouseAim ? this.mouseAim(p.x, p.z) : this.autoAim(s, p.x, p.z)) : null;
      wire = encodeInput({ seq, mx: i.mx, mz: i.mz, jump: i.jump, crouch: i.crouch, prone: i.prone, ride: i.ride, fire: i.fire, aim });
    }
    const input = decodeInput(wire)!;
    const grounded = p.grounded;
    this.predictor.apply(input, s);
    if (grounded && !p.grounded && p.vy > 0) this.sound.play('jump');
    this.sprint = this.shoulder !== null && sprinting(input) && !p.crouch && !p.prone;
    this.link.sendInput(wire);

    if (input.grenade && !this.grenadeHeld && !p.climbing && me.grenades > 0) this.sound.play('throw');
    this.grenadeHeld = input.grenade === true;
    this.cooldown = Math.max(0, this.cooldown - DT);
    const id = heldWeapon({ riding: p.riding, weapon: me.weapon });
    const w = weaponFor(this.mode, id);
    if (this.shoulder && input.reload && !p.riding && me.mag < w.mag) this.reloadSeq = seq;
    if (p.climbing) return; // both hands on the wall
    if (!input.fire || this.cooldown > 0 || (this.shoulder && !p.riding && !this.loaded(me))) return;
    this.cooldown = w.cooldown;
    this.sound.play(id);
    const from = p.riding ? this.mountOf(me.slot)?.fire() : undefined;
    if (this.shoulder) {
      if (!p.riding) this.unconfirmedShots.push(seq);
      const { up, side } = RECOIL[id];
      const k = p.prone ? PRONE_RECOIL : p.crouch ? CROUCH_RECOIL : 1;
      this.input.kick(up * k, (Math.random() * 2 - 1) * side * k);
    }
    const pitch = this.shoulder ? input.pitch ?? 0 : 0;
    const flat = Math.cos(pitch);
    for (let k = 0; k < w.pellets; k++) {
      const a = p.facing + (w.pellets > 1 ? (k / (w.pellets - 1) - 0.5) * w.arc : 0);
      this.fx.predictShot({
        owner: me.slot, w: id, x: p.x + Math.cos(a) * MUZZLE_FORWARD, y: p.y + muzzleHeight(p), z: p.z + Math.sin(a) * MUZZLE_FORWARD,
        vx: Math.cos(a) * flat * w.speed, vy: Math.sin(pitch) * w.speed, vz: Math.sin(a) * flat * w.speed, ttl: w.ttl,
      }, from);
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

  /** End of the cannon, as drawn, of the monster that fired from here. */
  private muzzleNear(at: { x: number; z: number }): Vector3 | undefined {
    let near = 4;
    let found: Actor | null = null;
    for (const { actor } of this.enemies.values()) {
      const d = Math.hypot(actor.root.position.x - at.x, actor.root.position.z - at.z);
      if (actor.muzzle && d < near) { near = d; found = actor; }
    }
    return found?.muzzle?.();
  }

  /** The T-Rex drawn under the player in `slot`. */
  private mountOf(slot: number): Trex | undefined {
    for (const n of this.mounts.values()) if (n.rider === slot) return n.actor;
    return undefined;
  }

  /** Keyboard and touch fire at the nearest enemy, so players can retreat while shooting. */
  private autoAim(s: GameState, x: number, z: number): number | null {
    let best: number | null = null;
    let min = 22;
    s.enemies.forEach((e) => {
      const d = Math.hypot(e.x - x, e.z - z) - ENEMIES[e.kind as EnemyKind].radius;
      if (d < min) { min = d; best = Math.atan2(e.z - z, e.x - x); }
    });
    return best;
  }

  private draw(s: GameState, now: number, dt: number, controlling: boolean): void {
    const time = now / 1000;
    const paused = s.phase === 'story' || s.phase === 'suspended' || s.phase === 'resuming' || !this.link.online();
    const tick = this.clock.tickAt(now) - (NET.interpolationMs / 1000) * TICK_RATE;
    const framed: { x: number; z: number }[] = [];
    if (controlling) this.input.glide(dt);
    const heading = this.heading.draw(dt);
    const lean = this.input.look.pitch * this.heading.lean;
    /** Who the shoulder camera follows: me or, once I am out, my teammate. */
    let subject: Subject | null = null as Subject | null;

    this.spots.begin();
    s.players.forEach((p, key) => {
      const node = this.players.get(key);
      if (!node) return;
      const mine = key === this.link.sessionId;
      const pred = this.predictor.now;
      const pose = mine ? { ...this.predictor.sample(this.wasControlling ? this.acc / DT : 1, dt), facing: this.shoulder && this.wasControlling ? heading : pred.facing } : node.track.sample(tick);
      if (!pose) return;
      const gone = p.status === 'respawning' || p.status === 'out';
      const { root } = node.actor;
      const stance = mine ? pred : p;
      root.visible = !gone && !(p.invulnerable && Math.floor(time * 12) % 2 === 0);
      node.marker.root.visible = !gone;
      if (this.shoulder) {
        if (mine) { node.marker.root.visible = false; if (this.shoulder.blocked) root.visible = false; }
        if (mine ? p.status !== 'out' : !subject) subject = { pose, crouch: stance.crouch, prone: stance.prone, riding: stance.riding };
      }
      if (!gone && !stance.riding) this.spots.put(pose.x, pose.y, pose.z, p.status === 'downed' || stance.prone ? 1.1 : 0.72);
      root.position.set(pose.x, pose.y, pose.z);
      root.rotation.y = -pose.facing;
      const airborne = mine ? !pred.grounded : !p.grounded;
      const moving = mine && this.wasControlling ? Math.abs(this.input.read().mx) + Math.abs(this.input.read().mz) > 0.1 : p.moving;
      const mount = stance.riding ? this.drawMount(s, p.slot, pose, dt, { moving: moving && !paused, airborne, time, pitch: mine && this.shoulder ? lean : 0 }) : null;
      if (mount) { root.position.set(mount.actor.root.position.x, mount.actor.root.position.y, mount.actor.root.position.z); mount.actor.root.visible = root.visible; }
      node.actor.animate({ saddle: mount?.actor.seat(), moving: moving && !paused, crouch: stance.crouch, prone: stance.prone, climbing: stance.climbing, airborne: !mount && airborne && p.status === 'alive', down: p.status === 'downed', windup: false, attack: false, time, pitch: mine && this.shoulder ? lean : 0, weapon: p.weapon as WeaponId });
      node.marker.root.position.set(pose.x, Math.max(0, pose.y), pose.z);
      node.marker.arrow.position.y = (p.status === 'downed' || stance.prone ? 1.3 : mount ? 3.75 : 2.35) + Math.sin(time * 4) * 0.07;
      node.marker.revive.visible = p.status === 'downed';
      node.marker.revive.scale.setScalar(p.revive > 0 ? 0.3 + p.revive * 0.7 : 1);
      if (!gone) framed.push(pose);
    });

    s.mounts.forEach((m) => { if (m.rider < 0) this.drawMount(s, -1, m, dt, { moving: false, airborne: false, time }, m); });

    let boss: { x: number } | null = null as { x: number } | null;
    this.input.steady(dt);
    this.targets = [];
    s.enemies.forEach((e, key) => {
      const node = this.enemies.get(key);
      const pose = node?.track.sample(tick);
      if (!node || !pose) return;
      node.actor.root.position.set(pose.x, pose.y, pose.z);
      node.actor.root.rotation.y = -pose.facing;
      this.spots.put(pose.x, pose.y, pose.z, ENEMIES[e.kind as EnemyKind].radius * 1.5);
      if (e.kind === 'boss') boss = pose;
      if (this.shoulder) this.targets.push({ kind: e.kind as EnemyKind, x: pose.x, y: pose.y, z: pose.z, leadX: e.x - pose.x, leadY: e.y - pose.y, leadZ: e.z - pose.z });
      node.actor.animate({ moving: e.anim === 'move' && !paused, crouch: false, prone: false, airborne: false, down: false, windup: e.anim === 'windup', attack: e.anim === 'attack', time });
    });

    if (!paused) this.updateGrenades(dt);
    this.spots.end();

    for (const g of this.pickups.values()) { g.children[0]!.rotation.y = time * 2; g.children[0]!.position.y = 0.75 + Math.sin(time * 3 + g.position.x) * 0.1; }

    const flagTaken = [...s.players.values()].some((p) => p.flag > 0);
    if (flagTaken && !paused) this.fireworks(dt);
    this.fx.update(dt, paused);
    if (this.shoulder) {
      if (subject) {
        this.shoulder.update(subject.pose, this.input.look, { crouch: subject.crouch, prone: subject.prone, riding: subject.riding, sprint: this.sprint && controlling }, dt, this.fx.shake);
        this.lighting.follow(subject.pose.x + Math.cos(this.input.look.yaw) * 14);
      }
    } else {
      const atFlag = s.zone >= this.level.zones.length && framed.some((p) => p.x > this.level.flagX - 12);
      this.rig.update(framed, boss, this.level.length, dt, this.fx.shake, atFlag ? CAMERA.flagDistance : undefined);
      this.lighting.follow(this.rig.centerX);
    }
    this.world.update(time, paused ? 0 : dt, flagTaken);
    if (this.canDraw) this.paint();
  }

  private fireworks(dt: number): void {
    this.nextFirework -= dt;
    if (this.nextFirework > 0) return;
    this.nextFirework = 0.25 + Math.random() * 0.3;
    const color = FIREWORKS[Math.floor(Math.random() * FIREWORKS.length)]!;
    this.fx.burst(this.level.flagX + (Math.random() - 0.4) * 9, 5 + Math.random() * 3, -1 - Math.random() * 4, 26, 5, color, 1.1, 0.17);
  }

  /** Draws the T-Rex of the rider in `slot`, or `free`, one nobody rides. */
  private drawMount(s: GameState, slot: number, pose: { x: number; y: number; z: number; facing: number }, dt: number, how: { moving: boolean; airborne: boolean; time: number; pitch?: number }, free?: MountState): MountNode | null {
    let node: MountNode | undefined;
    s.mounts.forEach((m, key) => { if (free ? m === free : m.rider === slot) node = this.mounts.get(key); });
    if (!node) return null;
    if (node.rider !== slot) {
      // It stays where it was drawn, and joins its rider from there.
      node.rider = slot;
      node.dx = node.x - pose.x; node.dy = node.y - pose.y; node.dz = node.z - pose.z;
      if (Math.hypot(node.dx, node.dz) > 4) node.dx = node.dy = node.dz = 0;
    }
    const k = Math.exp(-14 * dt);
    node.dx *= k; node.dy *= k; node.dz *= k;
    node.x = pose.x + node.dx; node.y = pose.y + node.dy; node.z = pose.z + node.dz;
    const { root } = node.actor;
    root.visible = true;
    root.position.set(node.x, node.y, node.z);
    root.rotation.y = -pose.facing;
    this.spots.put(node.x, node.y, node.z, 1.5);
    node.actor.animate({ ...how, crouch: false, prone: false, down: free?.hp === 0, windup: false, attack: false });
    return node;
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
      tick: s.tick, phase: s.phase, flagX: this.level.flagX, mode: this.mode, level: this.level.id, look: { ...this.input.look }, sprint: this.sprint, mag: this.me()?.mag, reload: this.me()?.reload, grenades: this.me()?.grenades, flying: this.grenades.size, me: { x: this.predictor.now.x, z: this.predictor.now.z, y: this.predictor.now.y, pending: this.predictor.unacknowledged },
      players: [...s.players.entries()].map(([key, p]) => ({ key, slot: p.slot, character: p.character, facing: p.facing, x: p.x, y: p.y, z: p.z, hp: p.hp, status: p.status, crouch: p.crouch, prone: p.prone, riding: p.riding, meat: p.meat, flag: p.flag, climbing: p.climbing, screen: screen(p.x, p.y + 1, p.z), head: head(key) })),
      mounts: [...s.mounts.entries()].map(([key, m]) => ({ key, rider: m.rider, hp: m.hp, tame: m.tame, x: m.x, y: m.y, z: m.z, drawn: this.mounts.get(key)?.actor.root.position.toArray() })),
      enemies: [...s.enemies.entries()].map(([key, e]) => ({ key, kind: e.kind, x: e.x, y: e.y, z: e.z, hp: e.hp, screen: screen(e.x, e.y + ENEMIES[e.kind as EnemyKind].height * 0.55, e.z), anim: e.anim })), score: s.score, zone: s.zone,
      bossScreen: [...s.enemies.values()].filter((e) => e.kind === 'boss').map((e) => screen(e.x, 2, e.z))[0],
      draws: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, gpuMs: this.gpu.ms,
    };
  }
}
