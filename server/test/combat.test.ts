import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE, BOSS_PHASES, BUFF, BUFFS, EXCLUSIVE, GRENADE, GameState, HEALING, PLAYER, PlayerState, REWARDS, TICK_RATE, WEAK_POINT, WEAPONS, WEAPON_RANK, WORLDS, bestWeapon, campaignLevel,
  encodeInput, enemyDef, levelOf, phaseOf, weaponFor, type BuffKind, type Fx, type GameMode, type Mission, type PickupKind, type PlayerInput, type RewardKind,
} from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';
import { AdaptiveDifficultySystem } from '../src/sim/combat/AdaptiveDifficultySystem.ts';
import { BossRewardSystem, type FightNow } from '../src/sim/combat/BossRewardSystem.ts';
import { clumsyFight } from './balance.ts';

const rng = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
let seq = 0;
const input = (o: Partial<PlayerInput> = {}) => encodeInput({ seq: ++seq, mx: 0, mz: 0, jump: false, crouch: false, fire: false, aim: null, ...o });

/** At the door of a boss. `wake`: it has already appeared. */
function arena({ mission = { world: 'desert', level: 5 } as Mission, players = 1, mode = 'side' as GameMode, wake = true, seed = 5 } = {}) {
  const state = new GameState();
  Object.assign(state, { ...mission, mode });
  const events: Fx[] = [];
  const level = levelOf(mission);
  const sim = new GameSim(state, level, (e) => events.push(e), rng(seed));
  for (let i = 0; i < players; i++) state.players.set(`p${i}`, new PlayerState({ slot: i, name: `P${i}` }));
  state.phase = 'playing';
  sim.start(99);
  const zone = level.zones.at(-1)!;
  const run = (ticks: number, each?: () => void) => { for (let i = 0; i < ticks && state.phase === 'playing'; i++) { each?.(); state.tick++; sim.tick(); } };
  const p = (i = 0) => state.players.get(`p${i}`)!;
  const boss = () => [...state.enemies.values()].find((e) => enemyDef(e.kind).brain === 'boss')!;
  const kinds = () => [...state.pickups.values()].map((k) => k.kind);
  if (wake) { state.pickups.clear(); state.players.forEach((q) => { q.x = zone.triggerX + 1; }); run(1); }
  /** Takes health from the boss as a shot of `p0` would. */
  const hurt = (damage: number) => {
    const key = [...state.enemies.keys()].find((k) => state.enemies.get(k) === boss())!;
    (sim as unknown as { hurtEnemy(k: string, e: unknown, d: number, by: string): void }).hurtEnemy(key, boss(), damage, 'p0');
  };
  /** Leaves an object at the feet of `p0`. */
  const give = (kind: PickupKind) => { (sim as unknown as { addPickup(k: PickupKind, x: number, z: number, ttl: number): void }).addPickup(kind, p().x, p().z, 5); run(1); };
  return { state, sim, events, level, zone, run, p, boss, kinds, hurt, give };
}

describe('BossRewardSystem', () => {
  const now: FightNow = { players: 1, struggle: 0, skill: 0, critical: false, exclusive: false };
  const never = () => 0.999;

  it('gives healing, then a weapon, then a shield, as health is taken', () => {
    const r = new BossRewardSystem(never);
    expect(r.damaged(0.86, now)).toEqual([]);
    expect(r.damaged(0.85, now)).toEqual(['heal']);
    expect(r.damaged(0.7, now)).toEqual(['weapon']);
    expect(r.damaged(0.5, now)).toEqual(['guard']);
  });

  it('cannot be milked: the same health never pays twice, and hitting without hurting pays nothing', () => {
    const r = new BossRewardSystem(() => 0); // every chance comes up
    r.damaged(0.6, now);
    for (let i = 0; i < 1000; i++) expect(r.damaged(0.6, now)).toEqual([]);
    expect(r.damaged(0.9, now)).toEqual([]);
    const most = (steps: number) => { const x = new BossRewardSystem(() => 0); let n = 0; for (let i = steps - 1; i >= 0; i--) n += x.damaged(i / steps, now).length; return n; };
    expect(most(5000)).toBe(most(20)); // many weak hits give as much as a few strong ones
  });

  it('gives each player their own, and is more generous in the critical phase and with those who fight well or struggle', () => {
    expect(new BossRewardSystem(never).damaged(0.85, { ...now, players: 2 })).toEqual(['heal', 'heal']);
    const base = BossRewardSystem.chance(now);
    for (const better of [{ critical: true }, { skill: 1 }, { struggle: 1 }]) expect(BossRewardSystem.chance({ ...now, ...better })).toBeGreaterThan(base);
    expect(BossRewardSystem.chance({ ...now, critical: true, skill: 1, struggle: 1 })).toBeLessThanOrEqual(REWARDS.maxChance);
  });

  it('a new boss starts over', () => {
    const r = new BossRewardSystem(never);
    r.damaged(0.1, now);
    r.begin();
    expect(r.damaged(0.85, now)).toEqual<RewardKind[]>(['heal']);
  });
});

describe('rewards on the ground', () => {
  it('fall near the boss, inside the arena and off the crates, have to be fetched, and then disappear', () => {
    for (const w of WORLDS) for (const seed of [3, 4, 5, 6]) {
      const a = arena({ mission: { world: w.id, level: 5 }, seed });
      a.p().x = a.zone.triggerX - 6;
      a.hurt(Math.ceil(a.boss().maxHp * 0.16));
      const [item] = [...a.state.pickups.values()];
      expect(item, w.id).toMatchObject({ kind: 'heal', y: 0 });
      expect(item!.x).toBeGreaterThanOrEqual(a.zone.triggerX);
      expect(item!.x).toBeLessThan(a.zone.gateX);
      expect(Math.abs(item!.z)).toBeLessThan(a.level.halfWidth);
      expect(a.events.some((e) => e.t === 'drop' && e.kind === 'heal')).toBe(true);
      a.p().hp = 50;
      expect(a.p().hp).toBe(50);
      expect(a.kinds()).toContain('heal'); // nothing is given from afar
    }
    const a = arena();
    a.hurt(Math.ceil(a.boss().maxHp * 0.16));
    a.state.enemies.clear();
    a.p().x = 1;
    a.run(Math.ceil((REWARDS.ttl - 1) * TICK_RATE));
    expect([...a.state.pickups.values()][0]!.ending).toBe(true);
    a.run(2 * TICK_RATE);
    expect(a.state.pickups.size).toBe(0);
  });

  it('a healing sphere gives back 25% of health, and stays for whoever needs none', () => {
    const a = arena({ wake: false });
    a.state.pickups.clear();
    a.give('heal');
    expect(a.kinds()).toEqual(['heal']);
    a.p().hp = 40;
    a.run(1);
    expect(a.p().hp).toBe(40 + PLAYER.maxHp * HEALING.heal);
    expect(a.state.pickups.size).toBe(0);
  });
});

describe('CombatBuffSystem', () => {
  it('each advantage lasts what it says, and starts over instead of adding up', () => {
    for (const kind of Object.keys(BUFFS) as BuffKind[]) {
      const a = arena({ wake: false });
      a.give(kind);
      expect(a.p()[kind]).toBe(BUFFS[kind].seconds);
      a.run(2 * TICK_RATE);
      a.give(kind);
      expect(a.p()[kind]).toBe(BUFFS[kind].seconds);
      a.run(BUFFS[kind].seconds * TICK_RATE - 2);
      expect(a.p()[kind]).toBe(1);
      a.run(3);
      expect(a.p()[kind]).toBe(0);
    }
  });

  it('the shield takes the damage first, breaks, and is lost with its time', () => {
    const a = arena({ wake: false });
    a.give('guard');
    a.sim.hurtPlayer('p0', 20, 'hazard');
    expect(a.p()).toMatchObject({ hp: 100, shield: BUFF.guard - 20 });
    a.sim.hurtPlayer('p0', 40, 'hazard');
    expect(a.p()).toMatchObject({ hp: 100 - (60 - BUFF.guard), shield: 0, guard: 0 });
    a.give('guard');
    a.run(BUFFS.guard.seconds * TICK_RATE + 1);
    expect(a.p().shield).toBe(0);
  });

  it('power and critical raise damage, never past the limit', () => {
    const dealt = (...kinds: BuffKind[]) => { const a = arena(); for (const k of kinds) a.give(k); const { hp } = a.boss(); a.hurt(100); return hp - a.boss().hp; };
    expect(dealt()).toBe(100);
    expect(dealt('power')).toBe(100 * BUFF.power);
    expect(dealt('crit')).toBe(100 * BUFF.crit);
    expect(dealt('power', 'crit')).toBe(100 * BUFF.maxDamage);
  });

  it('speed runs faster; energy fires faster and refills the magazine and the grenades', () => {
    const ran = (fast: boolean) => { const a = arena({ wake: false }); if (fast) a.give('haste'); const { z } = a.p(); a.run(10, () => a.sim.pushInput('p0', input({ mz: 1 }))); return a.p().z - z; };
    expect(ran(true) / ran(false)).toBeCloseTo(BUFF.haste, 1);
    const shots = (quick: boolean) => { const a = arena({ wake: false }); if (quick) a.give('energy'); a.run(60, () => a.sim.pushInput('p0', input({ fire: true, aim: Math.PI }))); return a.events.filter((e) => e.t === 'shot').length; };
    expect(shots(true)).toBeGreaterThan(shots(false));
    const a = arena({ wake: false, mode: 'shoulder' });
    Object.assign(a.p(), { mag: 1, grenades: 0 });
    a.give('energy');
    expect(a.p()).toMatchObject({ mag: weaponFor('shoulder', 'rifle').mag, grenades: GRENADE.max });
  });

  it('falling loses them all', () => {
    const a = arena({ wake: false, players: 2 });
    for (const k of Object.keys(BUFFS) as BuffKind[]) a.give(k);
    a.sim.hurtPlayer('p0', 900, 'hazard');
    expect(a.p()).toMatchObject({ status: 'downed', power: 0, energy: 0, guard: 0, haste: 0, crit: 0, shield: 0 });
  });
});

describe('WeaponUpgradeSystem', () => {
  it('each stretch of the campaign has a better weapon', () => {
    expect([1, 5, 6, 10, 11, 15, 16, 50].map(bestWeapon)).toEqual(['laser', 'laser', 'plasma', 'plasma', 'rail', 'rail', 'storm', 'storm']);
    expect([campaignLevel('jungle-1'), campaignLevel('beach-1'), campaignLevel('space-5'), campaignLevel('bootcamp')]).toEqual([1, 6, 50, 0]);
    const perSecond = (['laser', 'plasma', 'rail', 'storm', 'omega'] as const).map((id) => { const { damage, pellets, cooldown, splash } = WEAPONS[id]; return (damage * pellets + (id === 'omega' ? splash!.edgeDamage : 0)) / cooldown; });
    expect(perSecond).toEqual([...perSecond].sort((a, b) => a - b));
  });

  it('they are found in the levels, run out, and give the usual weapon back', () => {
    const kinds = (world: Mission['world']) => { const a = arena({ mission: { world, level: 5 }, wake: false }); return a.kinds(); };
    expect(WORLDS.slice(1, 2).flatMap((w) => kinds(w.id))).toContain('plasma');
    for (const w of WORLDS.slice(1)) expect(kinds(w.id), w.id).not.toContain('laser');
    const a = arena({ wake: false });
    a.state.pickups.clear();
    a.give('rail');
    expect(a.p()).toMatchObject({ weapon: 'rail', ammo: WEAPONS.rail.ammo });
    a.run(TICK_RATE * 12, () => a.sim.pushInput('p0', input({ fire: true, aim: Math.PI })));
    expect(a.p()).toMatchObject({ weapon: 'rifle', ammo: -1 });
  });

  it('a worse one never replaces a better one', () => {
    const a = arena({ wake: false });
    a.state.pickups.clear();
    a.give('storm');
    a.give('spread');
    expect(a.p().weapon).toBe('storm');
    expect(WEAPON_RANK.omega).toBeGreaterThan(WEAPON_RANK.storm);
  });

  it('only the bosses from level 20 on drop the exclusive weapon, in their critical phase', () => {
    for (const w of WORLDS) {
      const mission: Mission = { world: w.id, level: 5 };
      const a = arena({ mission });
      for (let i = 0; i < 18 && a.boss(); i++) { a.hurt(Math.floor(a.boss().maxHp * 0.05)); a.state.pickups.clear(); (a.sim as unknown as { pickupTtl: Map<string, number> }).pickupTtl.clear(); }
      const dropped = a.events.flatMap((e) => e.t === 'drop' ? [e.kind] : []);
      expect(dropped, w.id).toContain(bestWeapon(campaignLevel(`${w.id}-5`)));
      expect(dropped.includes(EXCLUSIVE.weapon as PickupKind), w.id).toBe(campaignLevel(`${w.id}-5`) >= EXCLUSIVE.from);
    }
  });
});

describe('phases of a boss', () => {
  it('go from defensive to critical, each announced once', () => {
    expect([1, 0.71, 0.7, 0.46, 0.45, 0.21, 0.2, 0.01].map(phaseOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    const a = arena();
    while (a.boss().hp > a.boss().maxHp * 0.1) a.hurt(Math.floor(a.boss().maxHp * 0.03));
    expect(a.events.flatMap((e) => e.t === 'phase' ? [e.phase] : [])).toEqual([2, 3, 4]);
    expect(BOSS_PHASES[4].pause).toBeLessThan(BOSS_PHASES[2].pause);
    expect(BOSS_PHASES[2].pause).toBeLessThan(BOSS_PHASES[1].pause);
  });

  it('only the vulnerable one shows a weak point, and shooting it hurts more', () => {
    for (const mode of ['side', 'shoulder'] as const) {
      const shot = (off: number) => {
        const a = arena({ mode });
        a.hurt(Math.ceil(a.boss().maxHp * 0.6));
        a.p().hp = 100;
        a.run(1);
        const boss = a.boss();
        expect(boss.exposed).toBe(true);
        Object.assign(boss, { x: a.zone.triggerX + 14, z: 0, weakAt: Math.PI + off });
        const { height } = enemyDef(boss.kind);
        Object.assign(a.p(), { x: boss.x - 7, z: 0, y: 0 });
        const { hp } = boss;
        const pitch = Math.atan2(height * 0.5 - PLAYER.muzzleStand, 7 - 0.7 - enemyDef(boss.kind).radius);
        a.sim.pushInput('p0', input({ fire: true, aim: 0, pitch }));
        for (let i = 0; i < 12 && boss.hp === hp; i++) { a.state.tick++; a.sim.tick(); boss.weakAt = Math.PI + off; }
        return { dealt: hp - boss.hp, weak: a.events.some((e) => e.t === 'weak') };
      };
      expect(shot(0), mode).toEqual({ dealt: WEAPONS.rifle.damage * WEAK_POINT.damage, weak: true });
      expect(shot(Math.PI / 2), mode).toEqual({ dealt: WEAPONS.rifle.damage, weak: false });
    }
    const a = arena();
    a.run(30);
    expect(a.boss().exposed).toBe(false);
    a.hurt(Math.ceil(a.boss().maxHp * 0.85));
    a.run(5);
    expect(a.boss()).toMatchObject({ phase: 4, exposed: false });
  });
});

describe('AdaptiveDifficultySystem', () => {
  const player = (hp: number) => new PlayerState({ slot: 0, name: 'P', hp });
  it('counts health, time, damage and lost attempts, and forgets them when the boss falls', () => {
    const d = new AdaptiveDifficultySystem();
    d.begin('beach-5');
    expect(d.struggle([player(100)])).toBe(0);
    const signs = [d.struggle([player(20)])];
    d.playerHurt(200); signs.push(d.struggle([player(20)]));
    for (let i = 0; i < 120 * TICK_RATE; i++) d.tick();
    signs.push(d.struggle([player(20)]));
    d.failed(); d.begin('beach-5');
    expect(d.attempts).toBe(1);
    expect(d.struggle([player(100)])).toBeCloseTo(ADAPTIVE.weights.attempts / ADAPTIVE.attempts);
    expect(signs).toEqual([...signs].sort((a, b) => a - b));
    d.begin('city-5'); expect(d.attempts).toBe(0);
    d.begin('beach-5'); d.beaten(); d.begin('beach-5');
    expect(d.attempts).toBe(0);
  });

  it('brings healing only to those who keep fighting, and only so many times', () => {
    const d = new AdaptiveDifficultySystem();
    d.begin('beach-5');
    d.playerHurt(1000);
    d.lifeLost(); d.lifeLost();
    const wait = () => { for (let i = 0; i < 60 * TICK_RATE; i++) d.tick(); };
    wait();
    expect(d.aid([player(20)], 1)).toBe(false); // has not touched the boss
    expect(d.aid([player(100)], 0.9)).toBe(false); // is well
    let aids = 0;
    for (let health = 0.95; health > 0.01; health -= 0.04) { wait(); if (d.aid([player(20)], health)) aids++; }
    expect(aids).toBe(ADAPTIVE.aid.max);
  });

  it('never changes the boss', () => {
    const a = arena();
    const { maxHp } = a.boss();
    for (let i = 0; i < 3; i++) { a.p().lives = 1; a.sim.hurtPlayer('p0', 900, 'hazard'); a.run(5); expect(a.state.phase).toBe('gameover'); a.state.phase = 'playing'; a.sim.start(99); a.p().x = a.zone.triggerX + 1; a.run(1); }
    expect(a.boss().maxHp).toBe(maxHp);
  });
});

describe('bosses from level 6 on can be beaten by people, not only by machines', () => {
  for (const w of WORLDS.slice(1)) it(w.id, () => {
    // Fires half of the time: wins at the first attempt.
    for (const seed of [1, 2, 3]) expect(clumsyFight(w.id, { fire: 0.5, sees: 0.4, tries: 1, seed }), `average, seed ${seed}`).toBe(1);
    // Fires less than a third of the time and never sees an attack coming: gets there in a few.
    for (const seed of [1, 2, 3]) expect(clumsyFight(w.id, { fire: 0.3, sees: 0, tries: 5, seed }), `beginner, seed ${seed}`).not.toBeNull();
  });
});
