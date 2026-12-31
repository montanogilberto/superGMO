import { schema, t, type SchemaType } from '@colyseus/schema';
import { MOUNT, PLAYER, type EnemyKind, type PickupKind, type WeaponId } from './config.ts';

export type Phase = 'lobby' | 'loading' | 'story' | 'playing' | 'suspended' | 'resuming' | 'gameover' | 'victory';
export type PlayerStatus = 'alive' | 'downed' | 'respawning' | 'out';
export type Connection = 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED';
/** Voice chat: '' = not using it. */
export type VoiceState = '' | 'on' | 'muted';
export type EnemyAnim = 'idle' | 'move' | 'windup' | 'attack';
export type { EnemyKind, PickupKind, WeaponId };

/** Synchronized room state. Only the server writes it. Never put invitation secrets here. */
export const PlayerState = schema({
  /** 0 = Player 1 (blue), 1 = Player 2 (red). */
  slot: t.uint8(),
  name: t.string(),
  /** CharacterId. */
  character: t.string().default('gael'),
  /** LoadoutId: the weapon this player starts with and returns to. */
  loadout: t.string().default('rifle'),
  host: t.boolean().default(false),
  ready: t.boolean().default(false),
  /** Wants to skip the scene on screen, or has finished its video. */
  skip: t.boolean().default(false),
  connection: t.string().default('CONNECTED'),
  latency: t.uint16().default(0),
  /** VoiceState. The audio itself never passes through the server. */
  voice: t.string().default(''),
  status: t.string().default('alive'),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  vy: t.float32().default(0),
  facing: t.float32().default(0),
  crouch: t.boolean().default(false),
  /** Lying face down (pecho tierra). Never together with `crouch`. */
  prone: t.boolean().default(false),
  grounded: t.boolean().default(true),
  /** Going up a wall. */
  climbing: t.boolean().default(false),
  moving: t.boolean().default(false),
  /** On a T-Rex (see `mounts`): x, y, z are its feet. */
  riding: t.boolean().default(false),
  invulnerable: t.boolean().default(false),
  hp: t.uint8().default(100),
  lives: t.uint8().default(PLAYER.lives),
  weapon: t.string().default('rifle'),
  /** -1 = unlimited. In `shoulder` mode, the rounds outside the magazine. */
  ammo: t.int16().default(-1),
  /** `shoulder` mode only: rounds in the magazine, and seconds left of the current reload (0 = not reloading). */
  mag: t.uint8().default(0),
  reload: t.float32().default(0),
  grenades: t.uint8().default(0),
  /** Temporary advantages: seconds left of each, rounded up; 0 = without it. */
  power: t.uint8().default(0),
  energy: t.uint8().default(0),
  guard: t.uint8().default(0),
  haste: t.uint8().default(0),
  crit: t.uint8().default(0),
  /** Damage the shield (`guard`) can still take. */
  shield: t.uint8().default(0),
  /** Pieces of meat carried, to tame a T-Rex. */
  meat: t.uint8().default(0),
  /** Seconds left for the current downed / respawning status. */
  timer: t.float32().default(0),
  /** 0..1 */
  revive: t.float32().default(0),
  kills: t.uint16().default(0),
  /** Points won at the flagpole; 0 = has not grabbed it. From then on the server moves this player. */
  flag: t.uint16().default(0),
  /** Last input applied, for client reconciliation. */
  lastSeq: t.uint32().default(0),
}, 'PlayerState');
export type PlayerState = SchemaType<typeof PlayerState>;

export const EnemyState = schema({
  kind: t.string(),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  facing: t.float32().default(Math.PI),
  hp: t.uint16().default(1),
  maxHp: t.uint16().default(1),
  anim: t.string().default('idle'),
  /** Bosses only: BossPhase, or 0. */
  phase: t.uint8().default(0),
  /** Bosses only: shows a weak point, on this side of its body (radians, in the world). */
  exposed: t.boolean().default(false),
  weakAt: t.float32().default(0),
}, 'EnemyState');
export type EnemyState = SchemaType<typeof EnemyState>;

export const PickupState = schema({ kind: t.string(), x: t.float32(), y: t.float32(), z: t.float32(), /** About to disappear. */ ending: t.boolean().default(false) }, 'PickupState');
export type PickupState = SchemaType<typeof PickupState>;

/** A T-Rex. While someone rides it, it is wherever its rider is. */
export const MountState = schema({
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  facing: t.float32().default(0),
  /** Slot of the rider, or -1. */
  rider: t.int8().default(-1),
  /** 0 = dead; it is removed shortly after. */
  hp: t.uint16().default(MOUNT.hp),
  /** Has been fed: anyone can ride it. */
  tame: t.boolean().default(false),
}, 'MountState');
export type MountState = SchemaType<typeof MountState>;

export const GameState = schema({
  phase: t.string().default('lobby'),
  solo: t.boolean().default(false),
  /** The level both players are in, or that the host has chosen in the lobby. */
  world: t.string().default('jungle'),
  level: t.uint8().default(1),
  /** GameMode. Fixed when the room is created. */
  mode: t.string().default('side'),
  /** Advances every server tick in every phase: it is the clock for interpolation. */
  tick: t.uint32().default(0),
  /** SceneId on screen and its line; empty when no scene is showing. */
  scene: t.string().default(''),
  line: t.uint8().default(0),
  score: t.uint32().default(0),
  /** Index into level.zones; equals zones.length once all are cleared and only the flag is left. */
  zone: t.uint8().default(0),
  zoneActive: t.boolean().default(false),
  /** Enemies destroyed / total in the active zone. */
  zoneKills: t.uint16().default(0),
  zoneTotal: t.uint16().default(0),
  minX: t.float32().default(0),
  maxX: t.float32().default(0),
  /** Seconds left to reconnect (suspended), until play resumes (resuming) or until the video is given up (story).
   *  Loading: longest wait for a slow player. */
  countdown: t.float32().default(0),
  players: t.map(PlayerState),
  enemies: t.map(EnemyState),
  pickups: t.map(PickupState),
  mounts: t.map(MountState),
  /** Training instead of the campaign: `world` and `level` do not count. Only the world map changes it. */
  training: t.boolean().default(false),
  /** Ticks played since the match started; pauses don't count. */
  played: t.uint32().default(0),
  /** Players are on the world map (worldMap.ts) and not in a level. In the lobby: the match will begin there. */
  map: t.boolean().default(false),
}, 'GameState');
export type GameState = SchemaType<typeof GameState>;
