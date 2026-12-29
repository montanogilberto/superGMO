import { bodyHeight, muzzleHeight,
  BOSS_CANNON, CAMERA, DT, ENEMIES, EnemyState, FLAG, GameState, GRENADE, HEADS, HEADSHOT, MAX_PLAYERS, MOUNT, MountState, MOVE, MUZZLE_FORWARD, NET, PickupState, PLAYER, PlayerState, RESPAWN, SCORE, SHELL, SOLO_HP_FACTOR,
  decodeInput, flagPrize, groundHeight, heldWeapon, loadoutOf, moveHorizontal, stepGrenade, stepMovement, weaponFor, wrapAngle,
  type EnemyKind, type Flying, type Fx, type GameMode, type Level, type PickupKind, type PlayerInput, type WeaponId,
} from '@sgmo/shared';

interface Projectile {
  id: number; owner: number; ownerKey: string | null;
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  ttl: number; damage: number; pierce: boolean; /** Explodes where it hits. */ shell: boolean; hit: Set<string>;
}

interface Grenade extends Flying { id: number; ownerKey: string; fuse: number }

/** Server-only player data: never synchronized. */
interface PlayerMeta {
  queue: PlayerInput[]; budget: number; starved: number; lastQueuedSeq: number;
  cooldown: number; invulnerable: number; jumpHeld: boolean;
  /** One throw per press. */
  grenadeHeld: boolean; grenadeCooldown: number;
  rideHeld: boolean; rideCooldown: number;
}

type BossMove = 'volley' | 'sweep' | 'slam' | 'summon';
interface EnemyMeta {
  cooldown: number; windup: number; /** Player keys that damaged it, for the teamwork bonus. */ damagedBy: Set<string>;
  strafe: number; low: boolean; move: BossMove; moveIndex: number; shots: number;
}

interface Shockwave { x: number; z: number; r: number; speed: number; max: number; hit: Set<string> }

const IDLE = (seq: number): PlayerInput => ({ seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null });
const BOSS_MOVES: BossMove[] = ['volley', 'slam', 'sweep', 'summon'];

/**
 * The authoritative game. Knows nothing about sockets: it takes raw player inputs,
 * advances one fixed tick at a time, writes GameState and reports one-off events.
 */
export class GameSim {
  readonly state: GameState;
  private readonly level: Level;
  private readonly emit: (fx: Fx) => void;
  private readonly rng: () => number;
  private readonly players = new Map<string, PlayerMeta>();
  private readonly enemies = new Map<string, EnemyMeta>();
  private readonly pickupTtl = new Map<string, number>();
  private projectiles: Projectile[] = [];
  private grenades: Grenade[] = [];
  private waves: Shockwave[] = [];
  /** Vertical speed of each T-Rex without a rider. */
  private readonly mountFall = new Map<string, number>();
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
  }

  /** Resets everything and puts the current players at the start of the level. */
  start(startZone = 0): void {
    const s = this.state;
    const zone = Math.min(startZone, this.level.zones.length);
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
      this.players.set(key, { queue: [], budget: 0, starved: 0, lastQueuedSeq: p.lastSeq, cooldown: 0, invulnerable: 0, jumpHeld: false, grenadeHeld: false, grenadeCooldown: 0, rideHeld: false, rideCooldown: 0 });
      Object.assign(p, {
        x: spawnX, y: groundHeight(spawnX, z, 99, PLAYER.radius, this.level), z, vy: 0, facing: 0, crouch: false, prone: false, grounded: true, climbing: false, moving: false, riding: false,
        hp: PLAYER.maxHp, lives: PLAYER.lives, status: 'alive', timer: 0, revive: 0, kills: 0, flag: 0, invulnerable: false, meat: 0,
      });
      this.equip(p, loadoutOf(p.loadout));
      this.refillGrenades(p);
    });
    for (const zone of this.level.zones) for (const p of zone.pickups) this.addPickup(p.kind, p.x, p.z, Infinity);
    this.level.mounts.forEach(({ x, z }, i) => {
      if (i % MAX_PLAYERS >= s.players.size) return;
      s.mounts.set(String(i), new MountState({ x, y: groundHeight(x, z, 99, PLAYER.radius, this.level), z, facing: 0, rider: -1 }));
    });
    this.updateBounds();
  }

  removePlayer(key: string): void {
    this.players.delete(key);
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

  /** Every zone is cleared: only the flag is left. */
  get cleared(): boolean { return this.state.zone >= this.level.zones.length; }
  /** The flag was taken. */
  get won(): boolean { return this.finished; }

  /** Advances the game one fixed step. Only call while the phase is 'playing'. */
  tick(): void {
    if (!this.allHolding()) this.state.played += 1; // the clock stops at the flag, not after the celebration
    this.updateBounds();
    this.state.players.forEach((p, key) => this.updatePlayer(p, key));
    this.updateMounts();
    this.updateZone();
    this.state.enemies.forEach((e, key) => this.updateEnemy(e, key));
    this.updateProjectiles();
    this.updateGrenades();
    this.updateShockwaves();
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

  private equip(p: PlayerState, id: WeaponId): void {
    const { ammo, mag } = weaponFor(this.mode, id);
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
    meta.cooldown = weapon.cooldown;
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
      const def = ENEMIES[e.kind as EnemyKind];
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

  /** `height`: where it hits, over the player's feet. On a T-Rex, low hits are for the T-Rex. */
  private hurtPlayer(key: string, damage: number, height = 0): void {
    const p = this.state.players.get(key);
    const meta = this.players.get(key);
    if (!p || !meta || p.status !== 'alive' || p.flag > 0 || meta.invulnerable > 0) return;
    if (p.riding && height < MOUNT.saddle) { this.hurtMount(p, meta, damage); return; }
    p.hp = Math.max(0, p.hp - damage);
    this.emit({ t: 'hurt', slot: p.slot });
    if (p.hp > 0) return;
    this.dismount(p);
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
      if (zone.finishX === undefined) this.spawnWave();
      return;
    }
    if (zone.finishX !== undefined) { if (this.allPast(zone.finishX)) this.clearZone(); return; }
    const alive = s.enemies.size;
    if (this.waveIndex < zone.waves.length) { if (alive <= 1) this.spawnWave(); return; }
    const targets = [...s.enemies.values()].some((e) => zone.id !== 'boss' || e.kind === 'boss');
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
      const x = kind === 'boss' ? zone.gateX - 7 : kind === 'generator' ? zone.gateX - 5
        : zone.gateX - 1 - this.rng() * (zone.gateX - zone.triggerX) * 0.55;
      const z = kind === 'boss' || kind === 'generator' ? 0 : side * (this.level.halfWidth + 1 + this.rng() * 2);
      this.spawnEnemy(kind, x, z);
    });
  }

  spawnEnemy(kind: EnemyKind, x: number, z: number): string {
    const def = ENEMIES[kind];
    const active = [...this.state.players.values()].filter((p) => p.status !== 'out').length;
    const hp = Math.round(def.hp * (active > 1 ? 1 : SOLO_HP_FACTOR));
    const key = String(this.nextId++);
    this.state.enemies.set(key, new EnemyState({ kind, x, y: kind === 'drone' ? 3 : 0, z, facing: Math.PI, hp, maxHp: hp, anim: 'idle' }));
    this.enemies.set(key, {
      cooldown: 1 + this.rng(), windup: 0, damagedBy: new Set(), strafe: this.rng() < 0.5 ? -1 : 1, low: false, move: 'volley', moveIndex: 0, shots: 0,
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

  private walk(e: EnemyState, meta: EnemyMeta, dx: number, dz: number, speed: number): void {
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const r = ENEMIES[e.kind as EnemyKind].radius;
    // Keep some distance from other enemies.
    let sx = 0;
    let sz = 0;
    this.state.enemies.forEach((o) => {
      if (o === e || o.kind === 'drone' !== (e.kind === 'drone')) return;
      const d = Math.hypot(e.x - o.x, e.z - o.z);
      if (d > 0.01 && d < 1.6) { sx += (e.x - o.x) / d; sz += (e.z - o.z) / d; }
    });
    const vx = (dx / len + sx * 0.6) * speed * DT;
    const vz = (dz / len + sz * 0.6) * speed * DT;
    if (e.kind === 'drone') { e.x += vx; e.z += vz; } else {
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
    if (!meta || e.kind === 'generator') return;
    const target = this.nearestPlayer(e);
    e.anim = 'idle';
    if (!target) return;
    const { p, dist } = target;
    const dx = p.x - e.x;
    const dz = p.z - e.z;
    if (meta.windup <= 0) e.facing = Math.atan2(dz, dx);
    meta.cooldown -= DT;
    if (e.kind === 'boss') { this.updateBoss(e, meta, p, dx, dz, dist); return; }

    if (meta.windup > 0) {
      meta.windup -= DT;
      e.anim = 'windup';
      if (meta.windup > 0) return;
      e.anim = 'attack';
      if (e.kind === 'grunt') {
        if (dist < 2 && p.y - e.y < 1.2) this.hurtPlayer(target.key, 12);
        meta.cooldown = 1.1;
      } else if (e.kind === 'gunner') {
        const y = meta.low ? 0.45 : 1.35;
        meta.low = !meta.low;
        this.enemyShot(e.x + Math.cos(e.facing) * 0.7, y, e.z + Math.sin(e.facing) * 0.7, e.facing, 0, 10, 12, true);
        meta.cooldown = 1.7 + this.rng() * 0.8;
      } else {
        this.enemyShot(e.x, e.y, e.z, e.facing, (p.y + aimedHeight(p) - e.y) / Math.max(1, dist), 9, 9);
        meta.cooldown = 1.8 + this.rng() * 0.8;
      }
      return;
    }

    const speed = ENEMIES[e.kind as EnemyKind].speed;
    if (e.kind === 'grunt') {
      if (dist < 1.6) { if (meta.cooldown <= 0) meta.windup = 0.45; } else this.walk(e, meta, dx, dz, speed);
      return;
    }
    const near = e.kind === 'gunner' ? 7 : 5;
    const far = e.kind === 'gunner' ? 12 : 8;
    const inside = Math.abs(e.z) < this.level.halfWidth - 0.6;
    if (meta.cooldown <= 0 && inside && dist < far + 3) { meta.windup = 0.5; return; }
    if (!inside) this.walk(e, meta, dx * 0.2, -e.z, speed);
    else if (dist > far) this.walk(e, meta, dx, dz, speed);
    else if (dist < near) this.walk(e, meta, -dx, Math.abs(e.z) > this.level.halfWidth - 1.2 ? 0 : -dz, speed);
    else if (e.kind === 'drone') this.walk(e, meta, 0, meta.strafe, speed * 0.6);
    if (e.kind === 'drone' && Math.abs(e.z) > this.level.halfWidth - 1.2) meta.strafe = -Math.sign(e.z);
  }

  private updateBoss(e: EnemyState, meta: EnemyMeta, p: PlayerState, dx: number, dz: number, dist: number): void {
    const angry = e.hp < e.maxHp / 2;
    if (meta.windup > 0) {
      meta.windup -= DT;
      e.anim = 'windup';
      if (meta.windup > 0) return;
      this.bossAttack(e, meta, angry);
      return;
    }
    if (meta.shots > 0) { // remaining bursts of a volley
      e.anim = 'attack';
      if (meta.cooldown <= 0) this.bossVolley(e, meta, p);
      return;
    }
    if (meta.cooldown <= 0) {
      meta.move = BOSS_MOVES[meta.moveIndex++ % BOSS_MOVES.length]!;
      meta.windup = angry ? 0.65 : 0.95;
      return;
    }
    if (dist > 7) this.walk(e, meta, dx, dz, ENEMIES.boss.speed * (angry ? 1.4 : 1));
    const zone = this.level.zones[this.state.zone]!;
    e.x = Math.min(zone.gateX - 3, Math.max(zone.triggerX + 6, e.x));
    e.z = Math.max(-3.5, Math.min(3.5, e.z));
  }

  private bossAttack(e: EnemyState, meta: EnemyMeta, angry: boolean): void {
    e.anim = 'attack';
    meta.cooldown = angry ? 1.3 : 2;
    if (meta.move === 'volley') {
      meta.shots = angry ? 5 : 3;
      meta.cooldown = 0;
    } else if (meta.move === 'sweep') { // chest-high fan: crouch
      const n = angry ? 13 : 9;
      for (let i = 0; i < n; i++) this.enemyShot(e.x, 1.4, e.z, e.facing + (i / (n - 1) - 0.5) * 2, 0, 9, 15, true);
    } else if (meta.move === 'slam') { // ground ring: jump
      this.waves.push({ x: e.x, z: e.z, r: 1.5, speed: 9, max: 22, hit: new Set() });
      this.emit({ t: 'wave', x: e.x, z: e.z, speed: 9, max: 22 });
    } else if (this.state.enemies.size < 5) {
      this.spawnEnemy('grunt', e.x, this.level.halfWidth + 1.5);
      this.spawnEnemy(angry ? 'drone' : 'grunt', e.x, -this.level.halfWidth - 1.5);
    }
  }

  private bossVolley(e: EnemyState, meta: EnemyMeta, p: PlayerState): void {
    const { forward, left, height } = BOSS_CANNON;
    const [cos, sin] = [Math.cos(e.facing), Math.sin(e.facing)];
    // The cannon is off to one side, so its aim turns inwards to meet the line the boss faces. Never closer than just past the muzzle.
    const dist = Math.max(forward + 2, Math.hypot(p.x - e.x, p.z - e.z));
    const yaw = e.facing + Math.atan2(left, dist - forward);
    const slope = (p.y + aimedHeight(p) - height) / Math.hypot(left, dist - forward);
    for (const off of [-0.16, 0, 0.16]) this.enemyShot(e.x + cos * forward + sin * left, height, e.z + sin * forward - cos * left, yaw + off, slope, 12, 12, true);
    meta.shots -= 1;
    meta.cooldown = meta.shots > 0 ? 0.35 : e.hp < e.maxHp / 2 ? 1.3 : 2;
  }

  // ---------------------------------------------------------------- projectiles

  private enemyShot(x: number, y: number, z: number, yaw: number, slope: number, speed: number, damage: number, cannon = false): void {
    this.shoot(-1, null, 'enemy', x, y, z, Math.cos(yaw) * speed, slope * speed, Math.sin(yaw) * speed, 2.6, damage, false, cannon);
  }

  private shoot(owner: number, ownerKey: string | null, w: WeaponId | 'enemy', x: number, y: number, z: number,
    vx: number, vy: number, vz: number, ttl: number, damage: number, pierce: boolean, cannon = false): void {
    const id = this.nextId++;
    this.projectiles.push({ id, owner, ownerKey, x, y, z, vx, vy, vz, ttl, damage, pierce, shell: w === 'cannon', hit: new Set() });
    const r = (n: number) => Math.round(n * 100) / 100;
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
      if (b.shell) {
        this.emit({ t: 'boom', x: b.x, y: b.y, z: b.z, size: 1.8 });
        this.blast(b, SHELL, b.ownerKey!, b.hit);
      }
      return false;
    };

    if (b.y < 0 || this.level.boxes.some((k) => b.y < k.h && Math.abs(b.x - k.x) < k.w / 2 && Math.abs(b.z - k.z) < k.d / 2)) return end('wall');

    if (b.owner >= 0) {
      for (const [key, e] of [...this.state.enemies.entries()]) {
        const def = ENEMIES[e.kind as EnemyKind];
        if (b.hit.has(key) || !sweepHits(x0, y0, z0, b, e, def.radius, def.height)) continue;
        b.hit.add(key);
        const head = this.mode === 'shoulder' && hitsHead(b, e);
        this.hurtEnemy(key, e, head ? Math.round(b.damage * HEADSHOT) : b.damage, b.ownerKey!);
        if (this.mode === 'shoulder') this.emit({ t: 'hit', slot: b.owner, head, kill: e.hp === 0 });
        if (!b.pierce) return end('enemy');
      }
    } else {
      for (const [key, p] of this.state.players.entries()) {
        if (p.status !== 'alive' || !sweepHits(x0, y0, z0, b, p, PLAYER.radius, bodyHeight(p))) continue;
        this.hurtPlayer(key, b.damage, b.y - p.y);
        return end('player');
      }
    }
    return b.ttl > 0;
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
      this.blast(g, GRENADE, g.ownerKey);
      return false;
    });
  }

  /** Hurts the enemies around an explosion, except those in `spared`. */
  private blast(at: { x: number; y: number; z: number }, { blast, damage, edgeDamage }: { blast: number; damage: number; edgeDamage: number }, by: string, spared?: Set<string>): void {
    let hits = 0;
    let kill = false;
    for (const [key, e] of [...this.state.enemies.entries()]) {
      if (spared?.has(key)) continue;
      const def = ENEMIES[e.kind as EnemyKind];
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
    meta.damagedBy.add(by);
    e.hp = Math.max(0, e.hp - damage);
    if (e.hp > 0) return;

    const kind = e.kind as EnemyKind;
    const def = ENEMIES[kind];
    this.state.enemies.delete(key);
    this.enemies.delete(key);
    this.state.score += def.score;
    if (meta.damagedBy.size > 1) this.bonus('teamwork', Math.round(def.score * (SCORE.teamworkMultiplier - 1)));
    const killer = this.state.players.get(by);
    if (killer) killer.kills += 1;
    // Boss reinforcements don't count towards the objective.
    if (this.level.zones[this.state.zone]?.id !== 'boss' || kind === 'boss') this.state.zoneKills += 1;
    this.emit({ t: 'boom', x: e.x, y: e.y + def.height / 2, z: e.z, size: kind === 'boss' ? 6 : kind === 'generator' ? 3.5 : 1.2 });
    if (kind !== 'boss' && kind !== 'generator' && this.rng() < 0.22) {
      const roll = this.rng();
      const z = Math.max(-this.level.halfWidth + 1, Math.min(this.level.halfWidth - 1, e.z));
      this.addPickup(roll < 0.5 ? 'health' : roll < 0.78 ? 'spread' : 'laser', e.x, z, 18);
    }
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

  private addPickup(kind: PickupKind, x: number, z: number, ttl: number): void {
    const key = String(this.nextId++);
    this.state.pickups.set(key, new PickupState({ kind, x, y: groundHeight(x, z, 99, 0.3, this.level), z }));
    this.pickupTtl.set(key, ttl);
  }

  private updatePickups(): void {
    for (const [key, item] of [...this.state.pickups.entries()]) {
      const ttl = this.pickupTtl.get(key)! - DT;
      this.pickupTtl.set(key, ttl);
      let taken = ttl <= 0;
      for (const p of this.state.players.values()) {
        if (taken || p.status !== 'alive' || Math.hypot(p.x - item.x, p.z - item.z) > (item.kind === 'meat' ? MOUNT.meatReach : 1.1) || Math.abs(p.y - item.y) > 1.2) continue;
        if (item.kind === 'health') {
          if (p.hp >= PLAYER.maxHp) continue;
          p.hp = Math.min(PLAYER.maxHp, p.hp + 40);
        } else if (item.kind === 'life') {
          p.lives = Math.min(9, p.lives + 1);
        } else if (item.kind === 'meat') {
          if (p.meat > 0) continue; // the other piece is for the teammate
          p.meat = 1;
        } else {
          const id = item.kind as WeaponId;
          const { ammo } = weaponFor(this.mode, id);
          if (p.weapon === id) p.ammo = Math.min(ammo * 2, p.ammo + ammo); else this.equip(p, id);
        }
        taken = true;
        this.emit({ t: 'pickup', slot: p.slot, kind: item.kind });
      }
      if (taken) { this.state.pickups.delete(key); this.pickupTtl.delete(key); }
    }
  }
}

/** Where drones and the boss aim on a player's body: they shoot from above, so lying down is no shelter from them. */
const aimedHeight = (p: PlayerState): number => p.riding ? MOUNT.riderAim : p.prone ? PLAYER.proneHeight / 2 : 0.8;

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
  const head = HEADS[e.kind as EnemyKind];
  if (!head) return false;
  const flat2 = b.vx * b.vx + b.vz * b.vz;
  if (flat2 === 0) return false;
  const t = ((e.x - b.x) * b.vx + (e.z - b.z) * b.vz) / flat2;
  if (Math.hypot(b.x + b.vx * t - e.x, b.z + b.vz * t - e.z) > head.radius) return false;
  const y = b.y + b.vy * t - e.y;
  return y >= head.from && y <= ENEMIES[e.kind as EnemyKind].height + 0.1;
}
