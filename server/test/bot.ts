import { enemyDef, findLevel, groundEffect, inArea, pulseAt, type Fx, type GameState, type InputWire } from '@sgmo/shared';

/** Plays with only what a real client receives: synchronized state and fx events. */
export class Bot {
  private seq: number;
  private waves: { x: number; z: number; speed: number; born: number }[] = [];
  private blasts: { x: number; z: number; r: number; until: number }[] = [];
  private stuck = 0;
  private lastX = 0;
  private readonly key: string;
  constructor(key: string, firstSeq = 0) { this.key = key; this.seq = firstSeq; }

  onFx(events: Fx[], tick: number): void {
    for (const e of events) {
      if (e.t === 'wave') this.waves.push({ x: e.x, z: e.z, speed: e.speed, born: tick });
      if (e.t === 'blast') this.blasts.push({ x: e.x, z: e.z, r: e.r, until: tick + e.delay * 30 + 3 });
    }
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
      const d = Math.hypot(e.x - me.x, e.z - me.z) + (enemyDef(e.kind).brain === 'boss' ? 6 : 0);
      if (d < dist) { dist = d; enemy = e; }
    });

    if (enemy && dist < 26) {
      aim = Math.atan2(enemy.z - me.z, enemy.x - me.x);
      fire = true;
      const want = enemyDef(enemy.kind).brain === 'boss' ? 14 : 8;
      if (dist > want) mx = Math.sign(enemy.x - me.x); else if (dist < want - 3) mx = -Math.sign(enemy.x - me.x);
      mz = Math.sin(s.tick / 14 + me.slot * 2);
    } else {
      mx = 1;
      mz = Math.max(-1, Math.min(1, (me.slot === 0 ? -1 : 1) - me.z));
    }
    if (mate) { mx = Math.sign(mate.x - me.x); mz = Math.max(-1, Math.min(1, mate.z - me.z)); }

    // Steps out of marked ground and around what burns.
    this.blasts = this.blasts.filter((b) => s.tick < b.until);
    const level = findLevel(s.world, s.level)!;
    const away = (x: number, z: number, side: boolean) => { const dx = me.x - x; const dz = me.z - z; const d = Math.hypot(dx, dz) || 1; mx = side ? mx : dx / d; mz = Math.abs(me.z) > 6 ? -Math.sign(me.z) : dz / d || 1; };
    for (const h of level.hazards) {
      if (h.type === 'push' || (h.type === 'pool' && h.damage === 0) || !inArea(h, me.x, me.z, 0.6)) continue;
      if (h.type === 'pool') { away(h.x, h.z, true); if (mx === 0) mx = 1; if (Math.abs(me.x - h.x) > h.w / 2 - 0.4) jump = true; }
      else if (pulseAt(h, s.tick).stage !== 'idle') away(h.x, h.z, false);
    }
    for (const b of this.blasts) if (Math.hypot(me.x - b.x, me.z - b.z) < b.r + 0.6) away(b.x, b.z, false);
    if (groundEffect(level, me.x, me.y, me.z).vx < 0 && mx === 0) mx = 0.4;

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
