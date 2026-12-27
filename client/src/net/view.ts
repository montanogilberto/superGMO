import { ENEMIES, characterOf, findLevel, weaponFor, type CharacterId, type Connection, type GameMode, type GameState, type Phase, type PlayerStatus, type SceneId, type WeaponId, type WorldId, type Zone } from '@sgmo/shared';

export interface PlayerView {
  slot: number; name: string; character: CharacterId; me: boolean; host: boolean; ready: boolean; skip: boolean; connection: Connection; latency: number;
  status: PlayerStatus; hp: number; lives: number; weapon: WeaponId; ammo: number; mag: number; grenades: number; /** 0..1 while reloading, otherwise null. */ reload: number | null; timer: number; revive: number; kills: number;
}
/** What React shows. Rounded, so it changes a few times per second instead of 30. */
export interface GameView {
  phase: Phase; /** Cutscene on screen, and its line. */ scene: SceneId | null; line: number; mode: GameMode; solo: boolean; world: WorldId; level: number; score: number; zone: number; zones: number; zoneId: Zone['id'] | null; zoneActive: boolean; zoneKills: number; zoneTotal: number;
  countdown: number; bossHp: number | null; players: PlayerView[];
}

export function toView(s: GameState, me: string, meConnection: Connection): GameView {
  const players: PlayerView[] = [];
  s.players.forEach((p, key) => players.push({
    slot: p.slot, name: p.name, character: characterOf(p.character, p.slot), me: key === me, host: p.host, ready: p.ready, skip: p.skip, connection: key === me ? meConnection : p.connection as Connection,
    latency: Math.round(p.latency / 10) * 10, status: p.status as PlayerStatus, hp: p.hp, lives: p.lives, weapon: p.weapon as WeaponId, ammo: p.ammo, mag: p.mag, grenades: p.grenades,
    reload: p.reload > 0 ? Math.round((1 - p.reload / weaponFor(s.mode as GameMode, p.weapon as WeaponId).reload) * 10) / 10 : null,
    timer: Math.ceil(p.timer), revive: Math.round(p.revive * 10) / 10, kills: p.kills,
  }));
  players.sort((a, b) => a.slot - b.slot);
  let bossHp: number | null = null;
  s.enemies.forEach((e) => { if (ENEMIES[e.kind]?.brain === 'boss') bossHp = Math.round((e.hp / e.maxHp) * 100) / 100; });
  const zones = findLevel(s.world, s.level)?.zones ?? [];
  return {
    phase: s.phase as Phase, scene: (s.scene || null) as SceneId | null, line: s.line, mode: s.mode as GameMode, solo: s.solo, world: s.world as WorldId, level: s.level, score: s.score, zone: s.zone, zones: zones.length, zoneId: zones[s.zone]?.id ?? null, zoneActive: s.zoneActive,
    zoneKills: s.zoneKills, zoneTotal: s.zoneTotal, countdown: Math.ceil(s.countdown), bossHp, players,
  };
}
