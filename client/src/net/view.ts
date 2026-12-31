import { BUFFS, ENEMIES, MOUNT, TICK_RATE, characterOf, gatheredAt, heldWeapon, loadoutOf, playedLevel, portalAt, weaponFor, type BossPhase, type BuffKind, type CharacterId, type Connection, type GameMode, type GameState, type LoadoutId, type Phase, type PlaceId, type PlayerStatus, type SceneId, type VoiceState, type WeaponId, type WorldId, type Zone } from '@sgmo/shared';

export interface PlayerView {
  /** Voice chat. */
  voice: VoiceState;
  slot: number; name: string; character: CharacterId; loadout: LoadoutId; me: boolean; host: boolean; ready: boolean; skip: boolean; connection: Connection; latency: number;
  status: PlayerStatus; prone: boolean; riding: boolean; /** A free T-Rex is within reach. */ canRide: boolean; /** The T-Rex within reach has to be fed first, and this player carries no meat. */ needsMeat: boolean; meat: number; /** 0..1: life of the T-Rex this player rides, or null. */ mountHp: number | null; hp: number; lives: number; weapon: WeaponId; ammo: number; mag: number; grenades: number; /** Temporary advantages, and seconds left of each. */ buffs: { kind: BuffKind; left: number }[]; /** 0..1 while reloading, otherwise null. */ reload: number | null; timer: number; revive: number; kills: number; /** Points won at the flagpole, 0 until then. */ flag: number;
}
/** What React shows. Rounded, so it changes a few times per second instead of 30. */
export interface GameView {
  /** On the world map; in the lobby, that the match begins there. */ map: boolean; /** Place whose portal I am on. */ portal: PlaceId | null; /** Everyone is on that portal, so it can be entered. */ gathered: boolean;
  /** Training instead of the campaign: `world` and `level` do not count. */ training: boolean; world: WorldId; level: number; zones: number; /** Seconds played; tenths once the match is over. */ seconds: number;
  phase: Phase; mode: GameMode; solo: boolean; score: number; zone: number; zoneId: Zone['id'] | null; zoneActive: boolean; zoneKills: number; zoneTotal: number;
  /** Scene on screen, and its line. */ scene: SceneId | null; line: number; countdown: number; bossHp: number | null; bossPhase: BossPhase; /** The boss shows its weak point. */ exposed: boolean; players: PlayerView[];
}

/** The same reach the server checks when the button is pressed. `fed`: only those this player can ride now. */
function freeMountNear(s: GameState, p: { x: number; y: number; z: number; meat: number }, fed: boolean): boolean {
  for (const m of s.mounts.values()) if (m.rider < 0 && m.hp > 0 && (!fed || m.tame || p.meat > 0) && m.x >= s.minX && m.x <= s.maxX && Math.hypot(m.x - p.x, m.z - p.z) < MOUNT.reach && Math.abs(m.y - p.y) <= MOUNT.landTo) return true;
  return false;
}

function mountHp(s: GameState, slot: number): number | null {
  for (const m of s.mounts.values()) if (m.rider === slot) return Math.round((m.hp / MOUNT.hp) * 100) / 100;
  return null;
}

export function toView(s: GameState, me: string, meConnection: Connection): GameView {
  const players: PlayerView[] = [];
  s.players.forEach((p, key) => {
    const canMount = p.status === 'alive' && !p.riding && p.flag === 0;
    const canRide = canMount && freeMountNear(s, p, true);
    players.push({
    voice: p.voice as VoiceState, slot: p.slot, name: p.name, character: characterOf(p.character, p.slot), loadout: loadoutOf(p.loadout), me: key === me, host: p.host, ready: p.ready, skip: p.skip, connection: key === me ? meConnection : p.connection as Connection,
    latency: Math.round(p.latency / 10) * 10, status: p.status as PlayerStatus, prone: p.prone, riding: p.riding, canRide, needsMeat: canMount && !canRide && freeMountNear(s, p, false), meat: p.meat, mountHp: p.riding ? mountHp(s, p.slot) : null, hp: p.hp, lives: p.lives, weapon: heldWeapon(p), ammo: p.riding ? -1 : p.ammo, mag: p.mag, grenades: p.grenades,
    buffs: (Object.keys(BUFFS) as BuffKind[]).filter((k) => p[k] > 0).map((kind) => ({ kind, left: p[kind] })),
    reload: p.reload > 0 && !p.riding ? Math.round((1 - p.reload / weaponFor(s.mode as GameMode, p.weapon as WeaponId).reload) * 10) / 10 : null,
    timer: Math.ceil(p.timer), revive: Math.round(p.revive * 10) / 10, kills: p.kills, flag: p.flag,
    });
  });
  players.sort((a, b) => a.slot - b.slot);
  let bossHp: number | null = null;
  let bossPhase: BossPhase = 1;
  let exposed = false;
  s.enemies.forEach((e) => {
    if (ENEMIES[e.kind]?.brain !== 'boss') return;
    bossHp = Math.round((e.hp / e.maxHp) * 100) / 100;
    bossPhase = (e.phase || 1) as BossPhase;
    exposed = e.exposed;
  });
  const zones = playedLevel(s)?.zones ?? [];
  const over = s.phase === 'victory' || s.phase === 'gameover';
  const mine = s.map && s.phase !== 'lobby' ? s.players.get(me) : undefined;
  return {
    map: s.map, portal: mine ? portalAt(mine.x, mine.z) : null, gathered: mine !== undefined && gatheredAt(s.players.values()) !== null,
    training: s.training, world: s.world as WorldId, level: s.level, zones: zones.length, seconds: over ? Math.round((s.played / TICK_RATE) * 10) / 10 : Math.floor(s.played / TICK_RATE),
    phase: s.phase as Phase, mode: s.mode as GameMode, solo: s.solo, score: s.score, zone: s.zone, zoneId: zones[s.zone]?.id ?? null, zoneActive: s.zoneActive,
    zoneKills: s.zoneKills, zoneTotal: s.zoneTotal, scene: s.phase === 'story' && s.scene ? s.scene as SceneId : null, line: s.line, countdown: Math.ceil(s.countdown), bossHp, bossPhase, exposed, players,
  };
}
