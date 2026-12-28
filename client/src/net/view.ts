import { ENEMIES, LEVELS, levelIdOf, TICK_RATE, MOUNT, characterOf, loadoutOf, weaponFor, type CharacterId, type Connection, type GameMode, type GameState, type LevelId, type LoadoutId, type Phase, type PlayerStatus, type SceneId, type VoiceState, type WeaponId } from '@sgmo/shared';

export interface PlayerView {
  /** Voice chat. */
  voice: VoiceState;
  slot: number; name: string; character: CharacterId; loadout: LoadoutId; me: boolean; host: boolean; ready: boolean; skip: boolean; connection: Connection; latency: number;
  status: PlayerStatus; prone: boolean; riding: boolean; /** A free T-Rex is within reach. */ canRide: boolean; hp: number; lives: number; weapon: WeaponId; ammo: number; mag: number; grenades: number; /** 0..1 while reloading, otherwise null. */ reload: number | null; timer: number; revive: number; kills: number;
}
/** What React shows. Rounded, so it changes a few times per second instead of 30. */
export interface GameView {
  level: LevelId; zoneCount: number; /** Seconds played; tenths once the match is over. */ seconds: number;
  phase: Phase; mode: GameMode; solo: boolean; score: number; zone: number; zoneId: string | null; zoneActive: boolean; zoneKills: number; zoneTotal: number;
  /** Video on screen. */ scene: SceneId | null; countdown: number; bossHp: number | null; players: PlayerView[];
}

/** The same reach the server checks when the button is pressed. */
function freeMountNear(s: GameState, p: { x: number; y: number; z: number }): boolean {
  for (const m of s.mounts.values()) if (m.rider < 0 && m.x >= s.minX && m.x <= s.maxX && Math.hypot(m.x - p.x, m.z - p.z) < MOUNT.reach && Math.abs(m.y - p.y) <= MOUNT.landTo) return true;
  return false;
}

export function toView(s: GameState, me: string, meConnection: Connection): GameView {
  const players: PlayerView[] = [];
  s.players.forEach((p, key) => players.push({
    voice: p.voice as VoiceState, slot: p.slot, name: p.name, character: characterOf(p.character, p.slot), loadout: loadoutOf(p.loadout), me: key === me, host: p.host, ready: p.ready, skip: p.skip, connection: key === me ? meConnection : p.connection as Connection,
    latency: Math.round(p.latency / 10) * 10, status: p.status as PlayerStatus, prone: p.prone, riding: p.riding, canRide: p.status === 'alive' && !p.riding && freeMountNear(s, p), hp: p.hp, lives: p.lives, weapon: p.weapon as WeaponId, ammo: p.ammo, mag: p.mag, grenades: p.grenades,
    reload: p.reload > 0 ? Math.round((1 - p.reload / weaponFor(s.mode as GameMode, p.weapon as WeaponId).reload) * 10) / 10 : null,
    timer: Math.ceil(p.timer), revive: Math.round(p.revive * 10) / 10, kills: p.kills,
  }));
  players.sort((a, b) => a.slot - b.slot);
  let bossHp: number | null = null;
  s.enemies.forEach((e) => { if (e.kind === 'boss' && ENEMIES.boss) bossHp = Math.round((e.hp / e.maxHp) * 100) / 100; });
  const zones = LEVELS[levelIdOf(s.level)].zones;
  const over = s.phase === 'victory' || s.phase === 'gameover';
  return {
    level: levelIdOf(s.level), zoneCount: zones.length, seconds: over ? Math.round((s.played / TICK_RATE) * 10) / 10 : Math.floor(s.played / TICK_RATE),
    phase: s.phase as Phase, mode: s.mode as GameMode, solo: s.solo, score: s.score, zone: s.zone, zoneId: zones[s.zone]?.id ?? null, zoneActive: s.zoneActive,
    zoneKills: s.zoneKills, zoneTotal: s.zoneTotal, scene: s.phase === 'story' && s.scene ? s.scene as SceneId : null, countdown: Math.ceil(s.countdown), bossHp, players,
  };
}
