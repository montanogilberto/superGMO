import { bodyHeight, muzzleHeight,
  CAMERA, DT, EnemyState, FLAG, GameState, GRENADE, HEADSHOT, MAX_PLAYERS, MOUNT, MountState, MOVE, MUZZLE_FORWARD, NET, PickupState, PLAYER, PlayerState, POOL_HEIGHT, RESPAWN, REWARDS, SCORE, SOLO_HP_FACTOR, WEAK_POINT, WEAPONS,
  decodeInput, enemyDef, flagPrize, groundHeight, heldWeapon, inArea, loadoutOf, moveHorizontal, overlapsBox, isBuff, isWeapon, phaseOf, pulseAt, shotCooldown, stepGrenade, stepMovement, weakPointAt, weaponFor, wrapAngle,
  type EnemyKind, type Flying, type Fx, type GameMode, type Level, type Performance, type Perks, type PickupKind, type PlayerInput, type RewardKind, type Splash, type WeaponId,
} from '@sgmo/shared';
import { BRAINS, type EnemyMeta } from './brains.ts';
import { AdaptiveDifficultySystem } from './combat/AdaptiveDifficultySystem.ts';
import { BossRewardSystem } from './combat/BossRewardSystem.ts';
import { CombatBuffSystem } from './combat/CombatBuffSystem.ts';
import { HealthPickupSystem } from './combat/HealthPickupSystem.ts';
import { WeaponUpgradeSystem } from './combat/WeaponUpgradeSystem.ts';

interface Projectile {
  id: number; owner: number; ownerKey: string | null;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  ttl: number; damage: number; pierce: boolean; /** Explodes where it hits. */ splash: Splash | null; hit: Set<string>;
}

interface Grenade extends Flying { id: number; ownerKey: string; fuse: number }

/** Server-only player data: never synchronized. */
interface PlayerMeta {
  queue: PlayerInput[]; budget: number; starved: number; lastQueuedSeq: number;
  cooldown: number; invulnerable: number; jumpHeld: boolean;
  perks: Perks; livesLost: number;
  /** Seconds inside a burning pool since the last damage, and the last firing of each pulse that hit. */
  burn: number; pulses: Map<number, number>;
  /** One throw per press. */
  grenadeHeld: boolean; grenadeCooldown: number;
  rideHeld: boolean; rideCooldown: number;
}

interface Shockwave { x: number; z: number; r: number; speed: number; max: number; hit: Set<string> }
interface Blast { x: number; z: number; r: number; left: number; damage: number }

const NO_PERKS: Perks = { lives: 0, armor: 0, shield: 0, ammo: 0, weapon: 'rifle' };
const IDLE = (seq: number): PlayerInput => ({ seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null });

/**
 * The authoritative game. Knows nothing about sockets: it takes raw player inputs,
 * advances one fixed tick at a time, writes GameState and reports one-off events.
 */
export class GameSim {
  readonly state: GameState;
  /** Changes only between matches. */
  level: Level;
  private readonly emit: (fx: Fx) => void;
  readonly rng: () => number;
  private readonly players = new Map<string, PlayerMeta>();
  private readonly enemies = new Map<string, EnemyMeta>();
  private readonly pickupTtl = new Map<string, number>();
  private readonly rewards: BossRewardSystem;
  private readonly healing = new HealthPickupSystem();
  private readonly weapons = new WeaponUpgradeSystem();
  private readonly buffs = new CombatBuffSystem();
  private readonly adaptive = new AdaptiveDifficultySystem();
  private projectiles: Projectile[] = [];
  private grenades: Grenade[] = [];
  private waves: Shockwave[] = [];
  /** Vertical speed of each T-Rex without a rider. */
  private readonly mountFall = new Map<string, number>();
  private blasts: Blast[] = [];
  private strikeIn = 0;
  /** Seconds each dead T-Rex stays on the ground. */
  private readonly corpses = new Map<string, number>();
  private nextId = 1;
  private waveIndex = 0;
  private finished = false;
  /** Seconds since the first grab of the flag, and since everyone is down with it. */
  private flagWait = 0;
  private celebrated = 0;
  /** Fixed when the room is created. */
  private get mode(): GameMode { return this.state.mode as GameMode; }

  constructor(state: GameState, level: Level, emit: (fx: Fx) => void, rng: () => number = Math.random) {
    this.state = state;
    this.level = level;
    this.emit = emit;
    this.rng = rng;
    this.rewards = new BossRewardSystem(rng);
  }

  /** Resets everything and puts the current players at the start of the level. `zone`: past the last one is the last one; Infinity, the flag. `perks`: what each player has earned in the campaign. */
  start(zone = 0, perks: ReadonlyMap<string, Perks> = new Map()): void {
    const s = this.state;
    zone = zone === Infinity ? this.level.zones.length : Math.min(zone, this.level.zones.length - 1);
    const spawnX = zone === 0 ? this.level.spawnX : zone < this.level.zones.length ? this.level.zones[zone]!.triggerX - 8 : this.level.flagX - 12;
    s.enemies.clear();
    s.pickups.clear();
    s.mounts.clear();
    this.mountFall.clear();
    this.corpses.clear();
    this.enemies.clear();
    this.pickupTtl.clear();
    this.projectiles = [];
    this.grenades = [];
    this.waves = [];
    this.blasts = [];
    this.adaptive.reset();
    this.weapons.begin(this.level.id);
    this.finished = false;
    this.flagWait = 0;
    this.celebrated = 0;
    s.score = 0;
    s.played = 0;
    s.zone = zone;
    s.zoneActive = false;
    s.zoneKills = 0;
    s.zoneTotal = 0;
    s.players.forEach((p, key) => {
      const z = p.slot === 0 ? -1.5 : 1.5;
      const own = perks.get(key) ?? NO_PERKS;
      this.players.set(key, {
        queue: [], budget: 0, starved: 0, lastQueuedSeq: p.lastSeq, cooldown: 0, invulnerable: 0, jumpHeld: false, grenadeHeld: false, grenadeCooldown: 0, rideHeld: false, rideCooldown: 0,
        perks: own, livesLost: 0, burn: 0, pulses: new Map(),
      });
      Object.assign(p, {
        x: spawnX, y: groundHeight(spawnX, z, 99, PLAYER.radius, this.level), z, vy: 0, facing: 0, crouch: false, prone: false, grounded: true, climbing: false, moving: false, riding: false,
        hp: PLAYER.maxHp, lives: PLAYER.lives + own.lives, status: 'alive', timer: 0, revive: 0, kills: 0, flag: 0, invulnerable: false, meat: 0,
      });
      this.buffs.clear(p, key);
      // The weapon earned in the campaign comes first; when it runs out, the chosen one is there.
      this.equip(p, own.weapon === 'rifle' ? loadoutOf(p.loadout) : own.weapon, own);
      this.refillGrenades(p);
    });
    for (const zone of this.level.zones) for (const p of zone.pickups) this.addPickup(this.weapons.found(p.kind), p.x, p.z, Infinity);
    this.level.mounts.forEach(({ x, z }, i) => {
      if (i % MAX_PLAYERS >= s.players.size) return;
      s.mounts.set(String(i), new MountState({ x, y: groundHeight(x, z, 99, PLAYER.radius, this.level), z, facing: 0, rider: -1 }));
    });
    this.updateBounds();
  }

  /** How a player did in this level, for their rewards. */
  performance(key: string): Performance {
    return { kills: this.state.players.get(key)?.kills ?? 0, livesLost: this.players.get(key)?.livesLost ?? 0, flag: this.state.players.get(key)?.flag ?? 0 };
  }

  private ammoFor(weapon: WeaponId, perks: Perks): number {
    const { ammo } = weaponFor(this.mode, weapon);
    return ammo < 0 ? -1 : Math.round(ammo * (1 + perks.ammo));
  }

  removePlayer(key: string): void {
    this.players.delete(key);
    this.buffs.forget(key);
  }

  /** Drops queued inputs; called when play stops or a connection is lost. */
  clearInputs(): void {
    for (const m of this.players.values()) { m.queue = []; m.budget = 0; m.starved = 0; m.jumpHeld = false; m.grenadeHeld = false; m.rideHeld = false; }
  }

  /** Accepts one untrusted input message. Returns false if it was rejected. */
  pushInput(key: string, raw: unknown): boolean {
    const meta = this.players.get(key);
    const input = decodeInput(raw);
    if (!meta || !input || input.seq <= meta.lastQueuedSeq) return false;
    meta.lastQueuedSeq = input.seq;
    meta.queue.push(input);
    // Old inputs are dropped, not played late: the client is corrected by reconciliation.
    if (meta.queue.length > NET.maxQueuedInputs) meta.queue.shift();
    return true;
  }

  /** Every zone of the level is cleared: only the flag is left. */
  get cleared(): boolean { return this.state.zone >= this.level.zones.length; }
  /** The flag was taken. */
  get won(): boolean { return this.finished; }

  /** Advances the game one fixed step. Only call while the phase is 'playing'. */
  tick(): void {
    if (!this.allHolding()) this.state.played += 1; // the clock stops at the flag, not after the celebration
    this.adaptive.tick();
    this.updateBounds();
    this.state.players.forEach((p, key) => { this.buffs.tick(p, key); this.updatePlayer(p, key); });
    this.updateMounts();
    this.updateZone();
    this.state.enemies.forEach((e, key) => this.updateEnemy(e, key));
    this.updateProjectiles();
    this.updateGrenades();
    this.updateShockwaves();
    this.updateBlasts();
    this.updateHazards();
    this.updatePickups();
    this.updateRescues();
    this.checkGameOver();
  }

  // ---------------------------------------------------------------- players

  private updateBounds(): void {
    const zone = this.level.zones[this.state.zone];
    let min = 0;
    let max = zone ? zone.gateX : this.level.flagX + FLAG.beyond;
    // Leash: nobody walks out of the frame the camera can show. With a camera each, there is no shared frame.
    if (this.mode === 'side') this.state.players.forEach((p) => {
      if (p.status !== 'alive' && p.status !== 'downed') return;
      min = Math.max(min, p.x - CAMERA.leash);
      max = Math.min(max, p.x + CAMERA.leash);
    });
    this.state.minX = min;
    this.state.maxX = max;
  }

  private updatePlayer(p: PlayerState, key: string): void {
    const meta = this.players.get(key);
    if (!meta) return;
    meta.cooldown = Math.max(0, meta.cooldown - DT);
    meta.grenadeCooldown = Math.max(0, meta.grenadeCooldown - DT);
    meta.rideCooldown = Math.max(0, meta.rideCooldown - DT);
    if (meta.invulnerable > 0) meta.invulnerable = Math.max(0, meta.invulnerable - DT);
    p.invulnerable = meta.invulnerable > 0;
    if (p.flag > 0) { this.slideDown(p, meta); return; }

    // One simulated step earned per tick, so sending inputs faster never moves anyone faster.
    meta.budget = Math.min(NET.maxQueuedInputs, meta.budget + 1);
    if (p.status === 'alive') {
      this.updateReload(p);
      if (meta.queue.length === 0) {
        if (++meta.starved >= NET.idleAfterTicks) { this.applyInput(p, key, meta, IDLE(p.lastSeq)); meta.budget = Math.max(0, meta.budget - 1); }
      } else {
        meta.starved = 0;
        while (meta.budget >= 1 && meta.queue.length > 0 && p.status === 'alive') {
          meta.budget -= 1;
          this.applyInput(p, key, meta, meta.queue.shift()!);
        }
      }
      return;
    }

    const last = meta.queue.at(-1);
    if (last) { p.lastSeq = last.seq; meta.queue = []; }
    p.moving = false;
    if (p.status === 'out') return;
    p.timer = Math.max(0, p.timer - DT);
    if (p.status === 'downed') {
      const floor = groundHeight(p.x, p.z, p.y, PLAYER.radius, this.level);
      p.y = Math.max(floor, p.y - 9 * DT);
      if (p.timer === 0 || !this.hasStanding()) this.loseLife(p);
    } else if (p.timer === 0) {
      this.respawn(p, meta);
    }
  }

  private applyInput(p: PlayerState, key: string, meta: PlayerMeta, input: PlayerInput): void {
    stepMovement(p, input, this.state, this.level, MOVE[this.mode]);
    p.lastSeq = input.seq;
    p.moving = Math.hypot(input.mx, input.mz) > 0.1;
    this.updateRiding(p, meta, input.ride === true);
    if (p.climbing) { meta.grenadeHeld = input.grenade === true; return; } // both hands on the wall
    if (this.mode === 'shoulder') {
      if (input.reload) this.startReload(p);
      if (input.grenade && !meta.grenadeHeld) this.throwGrenade(p, key, meta, input.pitch ?? 0);
      meta.grenadeHeld = input.grenade === true;
    }
    if (input.fire && meta.cooldown <= 0) this.fire(p, key, meta, input.pitch ?? 0);
  }

  // ---------------------------------------------------------------- T-Rex

  private updateRiding(p: PlayerState, meta: PlayerMeta, held: boolean): void {
    const pressed = held && !meta.rideHeld;
    meta.rideHeld = held;
    if (p.riding) {
      if (!pressed) return;
      this.dismount(p);
      this.stepAside(p);
      meta.rideCooldown = MOUNT.cooldown;
      return;
    }
    // With the button from beside it, or by landing on its back.
    const landing = !p.grounded && p.vy < 0 && meta.rideCooldown === 0;
    if (!pressed && !landing) return;
    let best: MountState | undefined;
    let min: number = pressed ? MOUNT.reach : MOUNT.landRadius;
    this.state.mounts.forEach((m) => {
      const above = p.y - m.y;
      if (m.rider >= 0 || m.hp === 0 || (!m.tame && p.meat === 0) || Math.abs(above) > MOUNT.landTo || (!pressed && above < MOUNT.landFrom)) return;
      // Out of the limits of the shared camera: the player could not go there on foot either.
      if (m.x < this.state.minX || m.x > this.state.maxX) return;
      const d = Math.hypot(m.x - p.x, m.z - p.z);
      if (d < min) { min = d; best = m; }
    });
    if (!best) return;
    if (!best.tame) { best.tame = true; p.meat -= 1; }
    best.rider = p.slot;
    Object.assign(p, { x: best.x, y: best.y, z: best.z, vy: 0, crouch: false, prone: false, grounded: true, riding: true });
    this.emit({ t: 'ride', slot: p.slot, on: true });
  }

  /** Leaves the T-Rex where it is. */
  private dismount(p: PlayerState): void {
    if (!p.riding) return;
    p.riding = false;
    this.state.mounts.forEach((m, key) => {
      if (m.rider !== p.slot) return;
      Object.assign(m, { x: p.x, y: p.y, z: p.z, facing: p.facing, rider: -1 });
      this.mountFall.set(key, 0);
    });
    this.emit({ t: 'ride', slot: p.slot, on: false });
  }

  /** Hops off to the side with more room. */
  private stepAside(p: PlayerState): void {
    const edge = this.level.halfWidth - PLAYER.radius;
    const land = (side: number) => {
      const to = { x: p.x, y: p.y, z: p.z };
      moveHorizontal(to, -Math.sin(p.facing) * side * MOUNT.exitSide, Math.cos(p.facing) * side * MOUNT.exitSide, PLAYER.radius, this.level);
      to.x = Math.min(this.state.maxX, Math.max(this.state.minX, to.x));
      to.z = Math.min(edge, Math.max(-edge, to.z));
      return { ...to, far: Math.hypot(to.x - p.x, to.z - p.z) };
    };
    const [right, left] = [land(1), land(-1)];
    const to = left.far > right.far + 0.01 ? left : right;
    Object.assign(p, { x: to.x, z: to.z, vy: MOUNT.exitHop, grounded: false });
  }

  /** The T-Rex takes the hit instead of its rider. When it dies, the rider falls off and goes on on foot. */
  private hurtMount(p: PlayerState, meta: PlayerMeta, damage: number): void {
    this.state.mounts.forEach((m, key) => {
      if (m.rider !== p.slot) return;
      m.hp = Math.max(0, m.hp - damage);
      this.emit({ t: 'mountHurt', slot: p.slot });
      if (m.hp > 0) return;
      this.dismount(p);
      this.stepAside(p);
      meta.rideCooldown = MOUNT.cooldown;
      meta.invulnerable = MOUNT.fallInvulnerable;
      this.corpses.set(key, MOUNT.corpse);
      this.emit({ t: 'mountDown', x: m.x, y: m.y, z: m.z });
    });
  }

  private updateMounts(): void {
    for (const [key, left] of this.corpses) {
      if (left > DT) { this.corpses.set(key, left - DT); continue; }
      this.corpses.delete(key);
      this.mountFall.delete(key);
      this.state.mounts.delete(key);
    }
    const riders = new Map([...this.state.players.values()].filter((p) => p.riding).map((p) => [p.slot, p]));
    this.state.mounts.forEach((m, key) => {
      const p = riders.get(m.rider);
      if (p) { m.x = p.x; m.y = p.y; m.z = p.z; m.facing = p.facing; return; }
      m.rider = -1; // also when its rider left the match
      const floor = groundHeight(m.x, m.z, m.y, PLAYER.radius, this.level);
      if (m.y <= floor) return;
      const vy = (this.mountFall.get(key) ?? 0) - PLAYER.gravity * DT;
      this.mountFall.set(key, vy);
      m.y = Math.max(floor, m.y + vy * DT);
    });
  }

  private refillGrenades(p: PlayerState): void { p.grenades = this.mode === 'shoulder' ? GRENADE.max : 0; }

  /** Energy fills the magazine without spending rounds, and the grenades. */
  private recharge(p: PlayerState): void {
    p.mag = weaponFor(this.mode, p.weapon as WeaponId).mag;
    p.reload = 0;
    this.refillGrenades(p);
  }

  private equip(p: PlayerState, id: WeaponId, perks = NO_PERKS): void {
    const { mag } = weaponFor(this.mode, id);
    const ammo = this.ammoFor(id, perks);
    p.weapon = id;
    p.mag = mag;
    p.ammo = ammo < 0 ? -1 : ammo - mag;
    p.reload = 0;
  }

  private startReload(p: PlayerState): void {
    if (p.riding) return; // the cannons need none
    const { mag, reload } = weaponFor(this.mode, p.weapon as WeaponId);
    if (p.reload === 0 && p.mag < mag && p.ammo !== 0) p.reload = reload;
  }

  private updateReload(p: PlayerState): void {
    if (p.reload === 0) return;
    p.reload = Math.max(0, p.reload - DT);
    if (p.reload > 0) return;
    const missing = weaponFor(this.mode, p.weapon as WeaponId).mag - p.mag;
    const rounds = p.ammo < 0 ? missing : Math.min(missing, p.ammo);
    p.mag += rounds;
    if (p.ammo > 0) p.ammo -= rounds;
  }

  private fire(p: PlayerState, key: string, meta: PlayerMeta, pitch: number): void {
    const id = heldWeapon(p);
    const weapon = weaponFor(this.mode, id);
    const free = this.mode === 'shoulder';
    if (free && !p.riding && (p.reload > 0 || p.mag === 0)) { this.startReload(p); return; }
    meta.cooldown = shotCooldown(p, weapon.cooldown);
    const y = p.y + muzzleHeight(p);
    const target = free ? null : this.aimAssist(p, y);
    const yaw = target ? target.yaw : p.facing;
    const flat = free ? Math.cos(pitch) : 1;
    const rise = free ? Math.sin(pitch) : target?.slope ?? 0;
    for (let i = 0; i < weapon.pellets; i++) {
      const a = yaw + (weapon.pellets > 1 ? (i / (weapon.pellets - 1) - 0.5) * weapon.arc : 0);
      const x = p.x + Math.cos(a) * MUZZLE_FORWARD;
      const z = p.z + Math.sin(a) * MUZZLE_FORWARD;
      this.shoot(p.slot, key, id, x, y, z, Math.cos(a) * flat * weapon.speed, rise * weapon.speed, Math.sin(a) * flat * weapon.speed,
        weapon.ttl, weapon.damage, weapon.pierce);
    }
    if (p.riding) return; // the cannons never run out
    if (!free) { if (p.ammo > 0 && --p.ammo === 0) this.equip(p, loadoutOf(p.loadout)); return; }
    p.mag -= 1;
    if (p.mag > 0) return;
    if (p.ammo === 0) this.equip(p, loadoutOf(p.loadout)); else this.startReload(p);
  }

  /** Bends shots slightly towards an enemy near the line of fire: touch screens can't aim finely. */
  private aimAssist(p: PlayerState, y: number): { yaw: number; slope: number } | null {
    let best: { yaw: number; slope: number } | null = null;
    let bestScore = Infinity;
    this.state.enemies.forEach((e) => {
      const def = enemyDef(e.kind);
      const dist = Math.hypot(e.x - p.x, e.z - p.z);
      if (dist > 26) return;
      const yaw = Math.atan2(e.z - p.z, e.x - p.x);
      const off = Math.abs(wrapAngle(yaw - p.facing));
      if (off > 0.35 + def.radius / Math.max(1, dist)) return;
      const score = off * 10 + dist * 0.2;
      if (score >= bestScore) return;
      bestScore = score;
      const targetY = Math.max(e.y + 0.2, Math.min(e.y + def.height * 0.8, y));
      best = { yaw, slope: (targetY - y) / Math.max(1, dist - def.radius) };
    });
    return best;
  }

  /** `damage` before the level's threat and the player's perks. `height`: where it hits, over the player's feet. On a T-Rex, low hits are for the T-Rex. */
  hurtPlayer(key: string, damage: number, by: 'enemy' | 'hazard' = 'enemy', height = 0): void {
    const p = this.state.players.get(key);
    const meta = this.players.get(key);
    if (!p || !meta || p.status !== 'alive' || p.flag > 0 || meta.invulnerable > 0) return;
    const threat = by === 'hazard' ? 1 : 1 + (this.level.threat - 1) * 0.5;
    if (p.riding && height < MOUNT.saddle) { this.hurtMount(p, meta, Math.max(1, Math.round(damage * threat))); return; }
    damage = Math.max(1, Math.round(damage * threat * (1 - (by === 'hazard' ? meta.perks.shield : meta.perks.armor))));
    const through = this.buffs.absorb(p, key, damage);
    if (through < damage) this.emit({ t: 'block', slot: p.slot, broken: p.shield === 0 });
    if (through === 0) return;
    this.adaptive.playerHurt(Math.min(p.hp, through));
    p.hp = Math.max(0, p.hp - through);
    this.emit({ t: 'hurt', slot: p.slot });
    if (p.hp > 0) return;
    this.dismount(p);
    this.buffs.clear(p, key);
    p.crouch = false;
    p.prone = false;
    p.climbing = false;
    p.vy = 0;
    p.reload = 0;
    p.revive = 0;
    p.status = 'downed';
    p.timer = RESPAWN.downedSeconds;
    // Nobody left to help: no point in waiting on the ground.
    if (!this.hasStanding()) this.loseLife(p);
  }

  /** Someone is up, or about to be, and could rescue a downed player. */
  private hasStanding(): boolean {
    for (const p of this.state.players.values()) if (p.status === 'alive' || p.status === 'respawning') return true;
    return false;
  }

  private loseLife(p: PlayerState): void {
    p.revive = 0;
    p.lives = Math.max(0, p.lives - 1);
    this.adaptive.lifeLost();
    this.state.players.forEach((q, key) => { const meta = this.players.get(key); if (q === p && meta) meta.livesLost += 1; });
    p.status = p.lives > 0 ? 'respawning' : 'out';
    p.timer = p.lives > 0 ? RESPAWN.respawnSeconds : 0;
  }

  private respawn(p: PlayerState, meta: PlayerMeta): void {
    let mate: PlayerState | undefined;
    this.state.players.forEach((q) => { if (q !== p && (q.status === 'alive' || q.status === 'downed')) mate = q; });
    const zone = this.level.zones[this.state.zone];
    const x = mate ? mate.x - 1.5 : this.state.zoneActive && zone ? zone.triggerX - 3 : p.x;
    p.x = Math.min(this.state.maxX, Math.max(this.state.minX, x));
    p.z = p.slot === 0 ? -1.5 : 1.5;
    p.y = 4; // drops in from above, clear of any box
    p.vy = 0;
    p.grounded = false;
    p.hp = PLAYER.maxHp;
    this.equip(p, loadoutOf(p.loadout));
    this.refillGrenades(p);
    p.timer = 0;
    p.status = 'alive';
    meta.invulnerable = RESPAWN.invulnerableSeconds;
    p.invulnerable = true;
  }

  private updateRescues(): void {
    this.state.players.forEach((p) => {
      if (p.status !== 'downed') return;
      let helped = false;
      this.state.players.forEach((q) => { if (q.status === 'alive' && Math.hypot(q.x - p.x, q.z - p.z) < RESPAWN.reviveRadius) helped = true; });
      p.revive = Math.max(0, Math.min(1, p.revive + (helped ? DT : -DT) / RESPAWN.reviveSeconds));
      if (p.revive < 1) return;
      p.status = 'alive';
      p.hp = Math.round(PLAYER.maxHp * RESPAWN.reviveHp);
      p.timer = 0;
      p.revive = 0;
      p.grounded = false;
      this.state.players.forEach((q, key) => { if (q === p) this.players.get(key)!.invulnerable = RESPAWN.invulnerableSeconds; });
      this.bonus('revive', SCORE.revive);
    });
  }

  private checkGameOver(): void {
    for (const p of this.state.players.values()) if (p.status !== 'out') return;
    this.adaptive.failed();
    this.state.phase = 'gameover';
  }

  private bonus(key: 'teamwork' | 'revive' | 'fullSquad' | 'zone' | 'stage' | 'flag', points: number): void {
    this.state.score += points;
    this.emit({ t: 'bonus', key, points });
  }

  // ---------------------------------------------------------------- mission

  private updateZone(): void {
    const s = this.state;
    const zone = this.level.zones[s.zone];
    if (!zone) { this.updateFlag(); return; }
    if (!s.zoneActive) {
      let reached = false;
      s.players.forEach((p) => { if (p.status === 'alive' && p.x >= zone.triggerX) reached = true; });
      if (!reached) return;
      s.zoneActive = true;
      s.zoneKills = 0;
      s.zoneTotal = zone.waves.flat().length;
      this.waveIndex = 0;
      this.strikeIn = this.level.strike?.every ?? 0;
      if (zone.finishX === undefined) this.spawnWave();
      return;
    }
    if (zone.finishX !== undefined) { if (this.allPast(zone.finishX)) this.clearZone(); return; }
    const alive = s.enemies.size;
    if (this.waveIndex < zone.waves.length) { if (alive <= 1) this.spawnWave(); return; }
    const targets = [...s.enemies.values()].some((e) => zone.id !== 'boss' || enemyDef(e.kind).brain === 'boss');
    if (targets) return;
    this.clearZone();
  }

  private allPast(x: number): boolean {
    const active = [...this.state.players.values()].filter((p) => p.status !== 'out');
    return active.length > 0 && active.every((p) => p.status === 'alive' && p.x >= x);
  }

  private clearZone(): void {
    const s = this.state;
    this.bonus(this.level.zones[s.zone]!.finishX === undefined ? 'zone' : 'stage', 500);
    s.players.forEach((p) => this.refillGrenades(p));
    if (!s.solo && s.players.size > 1 && [...s.players.values()].every((p) => p.status === 'alive')) this.bonus('fullSquad', SCORE.fullSquad);
    this.projectiles = this.projectiles.filter((b) => b.owner >= 0);
    this.blasts = [];
    s.zoneActive = false;
    s.zone += 1;
    if (s.zone < this.level.zones.length) return;
    s.enemies.clear();
    this.enemies.clear();
    this.waves = [];
  }

  // ---------------------------------------------------------------- flag

  private updateFlag(): void {
    const { flagX } = this.level;
    this.state.players.forEach((p) => {
      if (p.status === 'alive' && p.flag === 0 && Math.abs(p.x - flagX) <= FLAG.reach) this.grabFlag(p);
    });
    if (![...this.state.players.values()].some((p) => p.flag > 0)) return;
    this.flagWait += DT;
    if (this.allHolding()) this.celebrated += DT;
    // A teammate who never comes can't hold the match for ever.
    if (this.celebrated < FLAG.celebrate && this.flagWait < FLAG.wait) return;
    this.finished = true;
    this.state.phase = 'victory';
  }

  private grabFlag(p: PlayerState): void {
    this.dismount(p); // the T-Rex stays where it was
    p.flag = flagPrize(p.y);
    // One on each side of the pole, facing it.
    const side = p.slot === 0 ? -1 : 1;
    Object.assign(p, { x: this.level.flagX + side * 0.4, y: Math.min(FLAG.top, p.y), vy: 0, facing: side < 0 ? 0 : Math.PI, crouch: false, prone: false, reload: 0, moving: false });
    this.bonus('flag', p.flag);
  }

  private slideDown(p: PlayerState, meta: PlayerMeta): void {
    const last = meta.queue.at(-1);
    if (last) { p.lastSeq = last.seq; meta.queue = []; }
    // To the pole first, then down.
    if (p.z !== 0) p.z = Math.abs(p.z) <= FLAG.swing * DT ? 0 : p.z - Math.sign(p.z) * FLAG.swing * DT;
    else p.y = Math.max(0, p.y - FLAG.slide * DT);
    p.climbing = p.y > 0;
    p.grounded = p.y === 0;
    if (p.grounded && this.mode === 'side') p.facing = Math.PI / 2; // to the camera
  }

  /** Everyone still in the match has taken the flag and is back on the ground. */
  private allHolding(): boolean {
    const active = [...this.state.players.values()].filter((p) => p.status !== 'out');
    return active.length > 0 && active.every((p) => p.flag > 0 && p.y === 0 && p.z === 0);
  }

  private spawnWave(): void {
    const zone = this.level.zones[this.state.zone]!;
    const kinds = zone.waves[this.waveIndex++]!;
    kinds.forEach((kind, i) => {
      const side = i % 2 === 0 ? -1 : 1;
      const { brain, radius } = enemyDef(kind);
      if (brain === 'boss' || brain === 'objective') { this.spawnEnemy(kind, zone.gateX - (brain === 'boss' ? 7 : 5), 0); return; }
      const x = zone.gateX - 1 - this.rng() * (zone.gateX - zone.triggerX) * 0.55;
      if (brain === 'turret') { // stands on the path from the start, clear of cover
        const at = { x, z: side * (2 + this.rng() * 3) };
        for (let n = 0; n < 12 && this.level.boxes.some((b) => overlapsBox(b, at.x, at.z, radius + 0.3)); n++) at.x -= 1;
        this.spawnEnemy(kind, at.x, at.z);
        return;
      }
      const z = side * (this.level.halfWidth + 1 + this.rng() * 2);
      this.spawnEnemy(kind, x, z);
    });
  }

  spawnEnemy(kind: EnemyKind, x: number, z: number): string {
    const def = enemyDef(kind);
    const active = [...this.state.players.values()].filter((p) => p.status !== 'out').length;
    const hp = Math.round(def.hp * this.level.threat * (active > 1 ? 1 : SOLO_HP_FACTOR));
    const key = String(this.nextId++);
    this.state.enemies.set(key, new EnemyState({ kind, x, y: def.altitude, z, facing: Math.PI, hp, maxHp: hp, anim: 'idle', phase: def.brain === 'boss' ? 1 : 0 }));
    if (def.brain === 'boss') { this.rewards.begin(); this.adaptive.begin(this.level.id); }
    this.enemies.set(key, {
      cooldown: 1 + this.rng(), windup: 0, damagedBy: new Set(), strafe: this.rng() < 0.5 ? -1 : 1, low: false, dash: 0, ran: new Set(), moveIndex: 0, shots: 0, spin: 0, weakIn: 0,
    });
    return key;
  }

  // ---------------------------------------------------------------- enemies

  private nearestPlayer(e: EnemyState): { p: PlayerState; key: string; dist: number } | null {
    let best: { p: PlayerState; key: string; dist: number } | null = null;
    this.state.players.forEach((p, key) => {
      if (p.status !== 'alive') return;
      const dist = Math.hypot(p.x - e.x, p.z - e.z);
      if (!best || dist < best.dist) best = { p, key, dist };
    });
    return best;
  }

  /** A wall higher than a gun stands between the two. */
  covered(from: { x: number; z: number }, to: { x: number; z: number }): boolean {
    const n = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z));
    return this.level.boxes.some((b) => {
      if (b.h < PLAYER.muzzleStand) return false;
      for (let i = 1; i < n; i++) if (inArea(b, from.x + ((to.x - from.x) * i) / n, from.z + ((to.z - from.z) * i) / n)) return true;
      return false;
    });
  }

  walk(e: EnemyState, meta: EnemyMeta, dx: number, dz: number, speed: number): void {
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const { radius: r, brain } = enemyDef(e.kind);
    const flies = brain === 'flyer';
    // Keep some distance from other enemies.
    let sx = 0;
    let sz = 0;
    this.state.enemies.forEach((o) => {
      if (o === e || (enemyDef(o.kind).brain === 'flyer') !== flies) return;
      const d = Math.hypot(e.x - o.x, e.z - o.z);
      if (d > 0.01 && d < 1.6) { sx += (e.x - o.x) / d; sz += (e.z - o.z) / d; }
    });
    const vx = (dx / len + sx * 0.6) * speed * DT;
    const vz = (dz / len + sz * 0.6) * speed * DT;
    if (flies) { e.x += vx; e.z += vz; } else {
      const x0 = e.x;
      const z0 = e.z;
      const blocked = moveHorizontal(e, vx, vz, r, this.level);
      // Pushing straight into a box: go around it.
      if (blocked && Math.hypot(e.x - x0, e.z - z0) < speed * DT * 0.4) {
        if (Math.abs(dx) > Math.abs(dz)) moveHorizontal(e, 0, meta.strafe * speed * DT, r, this.level);
        else moveHorizontal(e, meta.strafe * speed * DT, 0, r, this.level);
        if (Math.abs(e.z) > this.level.halfWidth - 1) meta.strafe = -Math.sign(e.z) || 1;
      }
    }
    e.anim = 'move';
  }

  private updateEnemy(e: EnemyState, key: string): void {
    const meta = this.enemies.get(key);
    const def = enemyDef(e.kind);
    if (!meta || def.brain === 'objective') return;
    const near = this.nearestPlayer(e);
    e.anim = 'idle';
    if (!near) return;
    const dx = near.p.x - e.x;
    const dz = near.p.z - e.z;
    if (meta.windup <= 0 && meta.dash <= 0) e.facing = Math.atan2(dz, dx);
    meta.cooldown -= DT;
    BRAINS[def.brain]({ sim: this, e, key, meta, def, target: { ...near, dx, dz } });
  }

  // ---------------------------------------------------------------- blasts and hazards

  /** Marks the ground now; whoever is still there when time runs out is hurt. */
  blast(x: number, z: number, r: number, delay: number, damage: number, look: string): void {
    const { halfWidth, length } = this.level;
    x = Math.max(0, Math.min(length, x));
    z = Math.max(-halfWidth, Math.min(halfWidth, z));
    this.blasts.push({ x, z, r, left: delay, damage });
    this.emit({ t: 'blast', x: round(x), z: round(z), r, delay, look });
  }

  shockwave(x: number, z: number, speed: number, max: number): void {
    this.waves.push({ x, z, r: 1.5, speed, max, hit: new Set() });
    this.emit({ t: 'wave', x, z, speed, max });
  }

  /** The enemy blows itself up: no points for anyone. */
  detonate(key: string, e: EnemyState, r: number, damage: number): void {
    this.state.enemies.delete(key);
    this.enemies.delete(key);
    if (this.level.zones[this.state.zone]?.id !== 'boss') this.state.zoneKills += 1;
    this.emit({ t: 'boom', x: e.x, y: e.y + 0.5, z: e.z, size: r });
    this.hurtAround(e.x, e.z, r, damage, 'enemy');
  }

  private hurtAround(x: number, z: number, r: number, damage: number, by: 'enemy' | 'hazard'): void {
    this.state.players.forEach((p, key) => { if (p.y < 3 && Math.hypot(p.x - x, p.z - z) < r) this.hurtPlayer(key, damage, by); });
  }

  private updateBlasts(): void {
    const { strike } = this.level;
    if (strike && this.state.zoneActive && (this.strikeIn -= DT) <= 0) {
      this.strikeIn = strike.every * (0.8 + this.rng() * 0.4);
      const up = [...this.state.players.values()].filter((p) => p.status === 'alive');
      const p = up[Math.floor(this.rng() * up.length)];
      if (p) this.blast(p.x + (this.rng() - 0.5) * 4, p.z + (this.rng() - 0.5) * 4, strike.radius, strike.delay, strike.damage, strike.look);
    }
    this.blasts = this.blasts.filter((b) => {
      b.left -= DT;
      if (b.left > 0) return true;
      this.hurtAround(b.x, b.z, b.r, b.damage, 'hazard');
      return false;
    });
  }

  private updateHazards(): void {
    this.state.players.forEach((p, key) => {
      const meta = this.players.get(key);
      if (!meta || p.status !== 'alive') return;
      let burning = 0;
      this.level.hazards.forEach((h, i) => {
        if (h.type === 'push' || !inArea(h, p.x, p.z)) return;
        if (h.type === 'pool') { if (p.y < POOL_HEIGHT) burning = Math.max(burning, h.damage); return; }
        const { stage, cycle } = pulseAt(h, this.state.tick);
        if (stage !== 'active' || p.y > 2.4 || meta.pulses.get(i) === cycle) return;
        meta.pulses.set(i, cycle);
        this.hurtPlayer(key, h.damage, 'hazard');
      });
      if (burning === 0) { meta.burn = 0; return; }
      // The first moment is free, so crossing the edge costs nothing.
      if ((meta.burn += DT) < 0.5) return;
      meta.burn = 0;
      this.hurtPlayer(key, burning / 2, 'hazard');
    });
  }

  // ---------------------------------------------------------------- projectiles

  /** `cannon`: leaves the gun of whoever fires it, if its model has one. */
  enemyShot(x: number, y: number, z: number, yaw: number, slope: number, speed: number, damage: number, cannon = false): void {
    this.shoot(-1, null, 'enemy', x, y, z, Math.cos(yaw) * speed, slope * speed, Math.sin(yaw) * speed, 2.6, damage, false, cannon);
  }

  private shoot(owner: number, ownerKey: string | null, w: WeaponId | 'enemy', x: number, y: number, z: number,
    vx: number, vy: number, vz: number, ttl: number, damage: number, pierce: boolean, cannon = false): void {
    const id = this.nextId++;
    this.projectiles.push({ id, owner, ownerKey, x, y, z, vx, vy, vz, ttl, damage, pierce, splash: w === 'enemy' ? null : WEAPONS[w].splash ?? null, hit: new Set() });
    const r = round;
    this.emit({ t: 'shot', id, owner, w, x: r(x), y: r(y), z: r(z), vx: r(vx), vy: r(vy), vz: r(vz), ttl, ...(cannon && { cannon }) });
  }

  private updateProjectiles(): void {
    this.projectiles = this.projectiles.filter((b) => {
      // Fast shots advance in short steps, or they would jump over a crate between two ticks.
      const steps = this.mode === 'shoulder' ? Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy, b.vz) * DT) / 0.5)) : 1;
      for (let i = 0; i < steps; i++) if (!this.advance(b, DT / steps)) return false;
      return true;
    });
  }

  /** Moves one projectile. Returns false when it is spent. */
  private advance(b: Projectile, dt: number): boolean {
    const x0 = b.x;
    const y0 = b.y;
    const z0 = b.z;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.ttl -= dt;
    const end = (hit: 'enemy' | 'player' | 'wall') => {
      this.emit({ t: 'end', id: b.id, x: b.x, y: b.y, z: b.z, hit });
      if (b.splash) {
        this.emit({ t: 'boom', x: b.x, y: b.y, z: b.z, size: b.splash.blast * 0.75 });
        this.explode(b, b.splash, b.ownerKey!, b.hit);
      }
      return false;
    };

    if (b.y < 0 || this.level.boxes.some((k) => b.y < k.h && Math.abs(b.x - k.x) < k.w / 2 && Math.abs(b.z - k.z) < k.d / 2)) return end('wall');

    if (b.owner >= 0) {
      for (const [key, e] of [...this.state.enemies.entries()]) {
        const def = enemyDef(e.kind);
        if (b.hit.has(key) || !sweepHits(x0, y0, z0, b, e, def.radius, def.height)) continue;
        b.hit.add(key);
        const head = this.mode === 'shoulder' && hitsHead(b, e);
        const weak = e.exposed && this.hitsWeakPoint(x0, z0, b, e);
        if (weak) this.emit({ t: 'weak', slot: b.owner, ...weakPointAt(e, def) });
        this.hurtEnemy(key, e, Math.round(b.damage * Math.max(head ? HEADSHOT : 1, weak ? WEAK_POINT.damage : 1)), b.ownerKey!);
        if (this.mode === 'shoulder') this.emit({ t: 'hit', slot: b.owner, head: head || weak, kill: e.hp === 0 });
        if (!b.pierce) return end('enemy');
      }
    } else {
      for (const [key, p] of this.state.players.entries()) {
        if (p.status !== 'alive' || !sweepHits(x0, y0, z0, b, p, PLAYER.radius, bodyHeight(p))) continue;
        this.hurtPlayer(key, b.damage, 'enemy', b.y - p.y);
        return end('player');
      }
    }
    return b.ttl > 0;
  }

  /** `x0`, `z0`: where the shot was just before touching the boss. */
  private hitsWeakPoint(x0: number, z0: number, b: Projectile, e: EnemyState): boolean {
    if (this.mode === 'side') return Math.abs(wrapAngle(Math.atan2(z0 - e.z, x0 - e.x) - e.weakAt)) < WEAK_POINT.angle;
    // It does not show from behind.
    if (Math.cos(e.weakAt) * b.vx + Math.sin(e.weakAt) * b.vz >= 0) return false;
    const at = weakPointAt(e, enemyDef(e.kind));
    const [dx, dy, dz] = [at.x - b.x, at.y - b.y, at.z - b.z];
    const t = (dx * b.vx + dy * b.vy + dz * b.vz) / (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    return Math.hypot(dx - b.vx * t, dy - b.vy * t, dz - b.vz * t) < WEAK_POINT.radius;
  }

  private throwGrenade(p: PlayerState, key: string, meta: PlayerMeta, pitch: number): void {
    if (p.grenades === 0 || meta.grenadeCooldown > 0) return;
    p.grenades -= 1;
    meta.grenadeCooldown = GRENADE.cooldown;
    const r = (n: number) => Math.round(n * 100) / 100;
    const flat = Math.cos(pitch) * GRENADE.speed;
    // Rounded first, so the server flies exactly what the browsers were told.
    const path: Flying = {
      x: r(p.x), y: r(p.y + (p.riding ? MOUNT.hand : p.crouch || p.prone ? muzzleHeight(p) : GRENADE.height)), z: r(p.z),
      vx: r(Math.cos(p.facing) * flat), vy: r(Math.sin(pitch) * GRENADE.speed + GRENADE.lift), vz: r(Math.sin(p.facing) * flat),
    };
    const id = this.nextId++;
    this.grenades.push({ ...path, id, ownerKey: key, fuse: GRENADE.fuse });
    this.emit({ t: 'grenade', id, owner: p.slot, ...path });
  }

  private updateGrenades(): void {
    this.grenades = this.grenades.filter((g) => {
      stepGrenade(g, this.level);
      g.fuse -= DT;
      if (g.fuse > 0) return true;
      this.emit({ t: 'boom', x: g.x, y: g.y, z: g.z, size: 3, id: g.id });
      this.explode(g, GRENADE, g.ownerKey);
      return false;
    });
  }

  /** Hurts the enemies around an explosion, except those in `spared`. */
  private explode(at: { x: number; y: number; z: number }, { blast, damage, edgeDamage }: Splash, by: string, spared?: Set<string>): void {
    let hits = 0;
    let kill = false;
    for (const [key, e] of [...this.state.enemies.entries()]) {
      if (spared?.has(key)) continue;
      const def = enemyDef(e.kind);
      // To the nearest point of the body, so big enemies are not harder to hit.
      const dist = Math.hypot(Math.max(0, Math.hypot(e.x - at.x, e.z - at.z) - def.radius), Math.max(0, e.y - at.y, at.y - e.y - def.height));
      if (dist > blast) continue;
      this.hurtEnemy(key, e, Math.round(damage + (edgeDamage - damage) * (dist / blast)), by);
      hits += 1;
      kill ||= e.hp === 0;
    }
    const owner = this.state.players.get(by);
    if (this.mode === 'shoulder' && hits > 0 && owner) this.emit({ t: 'hit', slot: owner.slot, head: false, kill });
  }

  private hurtEnemy(key: string, e: EnemyState, damage: number, by: string): void {
    const meta = this.enemies.get(key);
    if (!meta) return;
    const striker = this.state.players.get(by);
    if (striker) damage = Math.round(damage * CombatBuffSystem.damage(striker));
    meta.damagedBy.add(by);
    e.hp = Math.max(0, e.hp - damage);
    const def = enemyDef(e.kind);
    const { brain } = def;
    if (brain === 'boss') this.bossHurt(e, meta, striker);
    if (e.hp > 0) return;

    this.state.enemies.delete(key);
    this.enemies.delete(key);
    this.state.score += def.score;
    if (meta.damagedBy.size > 1) this.bonus('teamwork', Math.round(def.score * (SCORE.teamworkMultiplier - 1)));
    if (striker) striker.kills += 1;
    // Boss reinforcements don't count towards the objective.
    if (this.level.zones[this.state.zone]?.id !== 'boss' || brain === 'boss') this.state.zoneKills += 1;
    this.emit({ t: 'boom', x: e.x, y: e.y + def.height / 2, z: e.z, size: brain === 'boss' ? 6 : brain === 'objective' ? 3.5 : 1.2 });
    if (brain !== 'boss' && brain !== 'objective' && this.rng() < 0.22) {
      const roll = this.rng();
      const z = Math.max(-this.level.halfWidth + 1, Math.min(this.level.halfWidth - 1, e.z));
      this.addPickup(roll < 0.5 ? 'health' : this.weapons.found(roll < 0.78 ? 'spread' : 'laser'), e.x, z, 18);
    }
  }

  // ---------------------------------------------------------------- boss fight

  /** The boss has lost health: maybe a new phase, and maybe it drops something. */
  private bossHurt(e: EnemyState, meta: EnemyMeta, striker: PlayerState | undefined): void {
    if (e.hp === 0) { this.adaptive.beaten(); return; }
    const health = e.hp / e.maxHp;
    const phase = phaseOf(health);
    if (phase !== e.phase) {
      e.phase = phase;
      e.exposed = false; // its brain shows the weak point, if this phase has one
      meta.weakIn = 0;
      this.emit({ t: 'phase', phase, x: round(e.x), z: round(e.z) });
    }
    const team = [...this.state.players.values()].filter((p) => p.status !== 'out');
    const critical = phase === 4;
    const drops = this.rewards.damaged(health, { players: team.length, struggle: this.adaptive.struggle(team), skill: this.adaptive.skill, critical, exclusive: this.weapons.exclusive });
    if (!drops.includes('heal') && this.adaptive.aid(team, health)) drops.push('heal');
    drops.forEach((kind, i) => this.dropReward(e, kind, critical, striker, i));
  }

  private dropReward(e: EnemyState, reward: RewardKind, critical: boolean, striker: PlayerState | undefined, i: number): void {
    const zone = this.level.zones[this.state.zone];
    if (!zone || [...this.pickupTtl.values()].filter((ttl) => ttl !== Infinity).length >= REWARDS.limit) return;
    const kind = reward === 'weapon' ? this.weapons.fromBoss(critical) : reward;
    const reach = enemyDef(e.kind).radius + REWARDS.distance;
    const towards = striker ? Math.atan2(striker.z - e.z, striker.x - e.x) : Math.PI;
    const edge = this.level.halfWidth - 1;
    let [x, z] = [e.x, e.z];
    // On the side of whoever fights, on open ground: not on a crate, not in the lava, not on top of another one.
    for (let n = 0; n < 16; n++) {
      const a = towards + (i % 2 ? -1 : 1) * (0.35 + this.rng() * 0.6) * (1 + n / 8);
      const far = reach + this.rng() * 2.5;
      x = Math.min(zone.gateX - 1, Math.max(zone.triggerX, e.x + Math.cos(a) * far));
      z = Math.min(edge, Math.max(-edge, e.z + Math.sin(a) * far));
      const taken = [...this.state.pickups.values()].some((p) => Math.hypot(p.x - x, p.z - z) < 1.4);
      if (!taken && !this.level.boxes.some((b) => overlapsBox(b, x, z, 0.6)) && !this.level.hazards.some((h) => h.type !== 'push' && inArea(h, x, z, 0.5))) break;
    }
    const y = this.addPickup(kind, x, z, REWARDS.ttl);
    this.emit({ t: 'drop', x: round(x), y: round(y), z: round(z), kind });
  }

  private updateShockwaves(): void {
    this.waves = this.waves.filter((w) => {
      const prev = w.r;
      w.r += w.speed * DT;
      this.state.players.forEach((p, key) => {
        const d = Math.hypot(p.x - w.x, p.z - w.z);
        if (w.hit.has(key) || d < prev - 0.4 || d > w.r + 0.2) return;
        if (p.y > 0.5) return;
        w.hit.add(key);
        this.hurtPlayer(key, 20);
      });
      return w.r < w.max;
    });
  }

  // ---------------------------------------------------------------- pickups

  private addPickup(kind: PickupKind, x: number, z: number, ttl: number): number {
    const key = String(this.nextId++);
    const y = groundHeight(x, z, 99, 0.3, this.level);
    this.state.pickups.set(key, new PickupState({ kind, x, y, z }));
    this.pickupTtl.set(key, ttl);
    return y;
  }

  private updatePickups(): void {
    for (const [itemKey, item] of [...this.state.pickups.entries()]) {
      const ttl = this.pickupTtl.get(itemKey)! - DT;
      this.pickupTtl.set(itemKey, ttl);
      item.ending = ttl < REWARDS.ending;
      const kind = item.kind as PickupKind;
      let taken = ttl <= 0;
      for (const [key, p] of this.state.players.entries()) {
        if (taken || p.status !== 'alive' || Math.hypot(p.x - item.x, p.z - item.z) > (item.kind === 'meat' ? MOUNT.meatReach : 1.1) || Math.abs(p.y - item.y) > 1.2) continue;
        if (HealthPickupSystem.handles(kind)) {
          if (!this.healing.take(p, kind)) continue;
        } else if (isBuff(kind)) {
          this.buffs.grant(p, key, kind);
          if (kind === 'energy') this.recharge(p);
        } else if (kind === 'life') {
          p.lives = Math.min(9, p.lives + 1);
        } else if (kind === 'meat') {
          if (p.meat > 0) continue; // the other piece is for the teammate
          p.meat = 1;
        } else if (isWeapon(kind)) {
          const id: WeaponId = kind;
          if (!this.weapons.accepts(p.weapon, id)) continue;
          const perks = this.players.get(key)?.perks ?? NO_PERKS;
          const ammo = this.ammoFor(id, perks);
          if (p.weapon === id) p.ammo = Math.min(ammo * 2, p.ammo + ammo); else this.equip(p, id, perks);
        }
        taken = true;
        this.emit({ t: 'pickup', slot: p.slot, kind });
      }
      if (taken) { this.state.pickups.delete(itemKey); this.pickupTtl.delete(itemKey); }
    }
  }
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Segment (previous position -> current) against an upright cylinder, so fast bullets never tunnel. */
function sweepHits(x0: number, y0: number, z0: number, b: { x: number; y: number; z: number }, t: { x: number; y: number; z: number }, r: number, h: number): boolean {
  const dx = b.x - x0;
  const dz = b.z - z0;
  const len2 = dx * dx + dz * dz;
  const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((t.x - x0) * dx + (t.z - z0) * dz) / len2));
  if (Math.hypot(x0 + dx * k - t.x, z0 + dz * k - t.z) > r + 0.12) return false;
  const y = y0 + (b.y - y0) * k;
  return y >= t.y && y <= t.y + h;
}

/** Whether the line of a shot passes through the head, not just the body around it. */
function hitsHead(b: Flying, e: EnemyState): boolean {
  const { head, height } = enemyDef(e.kind);
  if (!head) return false;
  const flat2 = b.vx * b.vx + b.vz * b.vz;
  if (flat2 === 0) return false;
  const t = ((e.x - b.x) * b.vx + (e.z - b.z) * b.vz) / flat2;
  if (Math.hypot(b.x + b.vx * t - e.x, b.z + b.vz * t - e.z) > head.radius) return false;
  const y = b.y + b.vy * t - e.y;
  return y >= head.from && y <= height + 0.1;
}
