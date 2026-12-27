import { JUNGLE, PLAYER, type Fx, type GameState, type InputWire } from '@sgmo/shared';

/** Plays with only what a real client receives: synchronized state and fx events. */
export class Bot {
  private seq: number;
  private waves: { x: number; z: number; speed: number; born: number }[] = [];
  private stuck = 0;
  private lastX = 0;
  private readonly key: string;
  constructor(key: string, firstSeq = 0) { this.key = key; this.seq = firstSeq; }

  onFx(events: Fx[], tick: number): void {
    for (const e of events) if (e.t === 'wave') this.waves.push({ x: e.x, z: e.z, speed: e.speed, born: tick });
  }

  think(s: GameState): InputWire {
    const me = s.players.get(this.key)!;
    let mx = 0;
    let mz = 0;
    let aim: number | null = null;
    let fire = false;
    let jump = false;

    let mate: { x: number; z: number } | undefined;
    s.players.forEach((p, k) => { if (k !== this.key && p.status === 'downed') mate = p; });
    let enemy: { x: number; z: number; kind: string } | undefined;
    let dist = Infinity;
    s.enemies.forEach((e) => {
      const d = Math.hypot(e.x - me.x, e.z - me.z) + (e.kind === 'boss' ? 6 : 0);
      if (d < dist) { dist = d; enemy = e; }
    });

    if (enemy && dist < 26) {
      aim = Math.atan2(enemy.z - me.z, enemy.x - me.x);
      fire = true;
      const want = enemy.kind === 'boss' ? 14 : 8;
      if (dist > want) mx = Math.sign(enemy.x - me.x); else if (dist < want - 3) mx = -Math.sign(enemy.x - me.x);
      mz = Math.sin(s.tick / 14 + me.slot * 2);
    } else {
      mx = 1;
      mz = Math.max(-1, Math.min(1, (me.slot === 0 ? -1 : 1) - me.z));
    }
    if (mate) { mx = Math.sign(mate.x - me.x); mz = Math.max(-1, Math.min(1, mate.z - me.z)); }

    this.stuck = Math.abs(me.x - this.lastX) < 0.02 && mx !== 0 ? this.stuck + 1 : 0;
    this.lastX = me.x;
    if (this.stuck > 8) jump = true;
    this.waves = this.waves.filter((w) => s.tick - w.born < 90);
    for (const w of this.waves) {
      const gap = Math.hypot(me.x - w.x, me.z - w.z) - (1.5 + (w.speed * (s.tick - w.born)) / 30);
      if (gap > 0 && gap < 1.6) jump = true;
    }
    this.seq += 1;
    return [this.seq, Math.round(mx * 100), Math.round(mz * 100), (jump ? 1 : 0) | (fire ? 4 : 0), aim];
  }
}

export const LAST_ZONE = JUNGLE.zones.length;
export const FULL_HP = PLAYER.maxHp;
