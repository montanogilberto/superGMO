import { Group, PCFSoftShadowMap, PerspectiveCamera, Plane, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, ACESFilmicToneMapping } from 'three';
import {
  DT, ENEMIES, JUNGLE, NET, PLAYER, TICK_RATE, WEAPONS, decodeInput, encodeInput,
  type EnemyKind, type Fx, type GameState, type PickupKind, type PlayerState, type WeaponId,
} from '@sgmo/shared';
import type { settings as Settings } from '../utils/settings';
import { CameraRig } from './camera';
import { Effects } from './effects';
import { Input } from './Input';
import { ServerClock, Track } from './interpolation';
import { makeEnemy, makeMarker, makePickup, makePlayer, type Actor } from './models';
import { Predictor } from './Predictor';
import { Sound } from './Sound';
import { buildWorld, type World } from './world';

/** What the engine needs from the network layer. */
/** Tangent of half the horizontal view angle, at least. */
const MIN_HALF_WIDTH = 0.37;

export interface Link { readonly state: GameState | null; readonly sessionId: string; readonly online: () => boolean; sendInput(i: ReturnType<typeof encodeInput>): void }

interface PlayerNode { actor: Actor; marker: ReturnType<typeof makeMarker>; track: Track; slot: number }
interface EnemyNode { actor: Actor; track: Track; hp: number }

/** Draws the synchronized state and turns the player's input into messages. Decides nothing about the rules. */
export class GameEngine {
  readonly input: Input;
  readonly sound = new Sound();
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(45, 1, 0.1, 260);
  private readonly rig = new CameraRig(this.camera);
  private readonly world: World;
  private readonly fx: Effects;
  private readonly predictor = new Predictor(JUNGLE);
  private readonly clock = new ServerClock();
  private readonly players = new Map<string, PlayerNode>();
  private readonly enemies = new Map<string, EnemyNode>();
  private readonly pickups = new Map<string, Group>();
  private queue: { at: number; e: Fx }[] = [];
  private frame = 0;
  private last = 0;
  private acc = 0;
  private cooldown = 0;
  private wasControlling = false;
  private readonly ray = new Raycaster();
  private readonly resize: ResizeObserver;
  private readonly host: HTMLElement;
  private readonly link: Link;

  constructor(host: HTMLElement, link: Link, quality: ReturnType<typeof Settings.get>['quality']) {
    this.host = host;
    this.link = link;
    const high = quality === 'high';
    this.renderer = new WebGLRenderer({ antialias: high, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, high ? 2 : 1.25));
    this.renderer.shadowMap.enabled = high;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    host.append(this.renderer.domElement);
    this.world = buildWorld(this.scene, JUNGLE, high);
    this.fx = new Effects(this.scene);
    this.input = new Input(this.renderer.domElement);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    this.sound.unlock();
    addEventListener('pointerdown', this.sound.unlock);
    addEventListener('keydown', this.sound.unlock);
    if (link.state) this.onState(link.state);
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.loop);
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.input.dispose();
    this.sound.dispose();
    removeEventListener('pointerdown', this.sound.unlock);
    removeEventListener('keydown', this.sound.unlock);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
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
        node = { actor: makeEnemy(e.kind as EnemyKind), track: new Track(), hp: e.hp };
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

    this.world.setGate(s.zoneActive && s.zone < JUNGLE.zones.length - 1 ? JUNGLE.zones[s.zone]!.gateX : null);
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
      const d = Math.hypot(e.x - x, e.z - z) - ENEMIES[e.kind as EnemyKind].radius;
      if (d < min) { min = d; best = Math.atan2(e.z - z, e.x - x); }
    });
    return best;
  }

  private draw(s: GameState, now: number, dt: number): void {
    const time = now / 1000;
    const paused = s.phase === 'suspended' || s.phase === 'resuming' || !this.link.online();
    const tick = this.clock.tickAt(now) - (NET.interpolationMs / 1000) * TICK_RATE;
    const framed: { x: number; z: number }[] = [];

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
      if (e.kind === 'boss') boss = pose;
      node.actor.animate({ moving: e.anim === 'move' && !paused, crouch: false, airborne: false, down: false, windup: e.anim === 'windup', attack: e.anim === 'attack', time });
    });

    for (const g of this.pickups.values()) { g.children[0]!.rotation.y = time * 2; g.children[0]!.position.y = 0.75 + Math.sin(time * 3 + g.position.x) * 0.1; }

    this.fx.update(dt, paused);
    this.rig.update(framed, boss, JUNGLE.length, dt, this.fx.shake);
    this.world.follow(this.rig.centerX, time);
    this.renderer.render(this.scene, this.camera);
  }

  /** Read-only numbers for automated tests and troubleshooting (`?debug` in the page). */
  debug() {
    const s = this.link.state!;
    const screen = (x: number, y: number, z: number) => { const v = new Vector3(x, y, z).project(this.camera); return { x: v.x, y: v.y }; };
    return {
      tick: s.tick, phase: s.phase, me: { x: this.predictor.now.x, z: this.predictor.now.z, y: this.predictor.now.y, pending: this.predictor.unacknowledged },
      players: [...s.players.entries()].map(([key, p]) => ({ key, slot: p.slot, x: p.x, y: p.y, z: p.z, hp: p.hp, status: p.status, crouch: p.crouch, screen: screen(p.x, p.y + 1, p.z) })),
      enemies: [...s.enemies.entries()].map(([key, e]) => ({ key, kind: e.kind, x: e.x, z: e.z, hp: e.hp, anim: e.anim })), score: s.score, zone: s.zone,
      bossScreen: [...s.enemies.values()].filter((e) => e.kind === 'boss').map((e) => screen(e.x, 2, e.z))[0],
      draws: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles,
    };
  }
}
