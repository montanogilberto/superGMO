import { GameState, PlayerState, TICK_RATE, WORLDS, perksOf, type Fx, type Level, type Mission, type Progress } from '@sgmo/shared';
import { GameSim } from '../src/sim/GameSim.ts';
import { Bot } from './bot.ts';

/** Bots play one level from start to end. `perks` as if the campaign had been played in order. */
export function simulate(mission: Mission, players: number, seed: number): { phase: string; zone: number; seconds: number; lives: number[]; state: GameState } {
  const i = WORLDS.findIndex((w) => w.id === mission.world);
  const level: Level = WORLDS[i]!.levels[mission.level - 1]!;
  const progress: Progress = { cleared: Object.fromEntries(WORLDS.slice(0, i).map((w) => [w.id, 5])), xp: 0 };
  const state = new GameState();
  Object.assign(state, mission);
  let events: Fx[] = [];
  let r = (seed * 7919) % 2147483647;
  const sim = new GameSim(state, level, (e) => events.push(e), () => { r = (r * 16807) % 2147483647; return r / 2147483647; });
  for (let n = 0; n < players; n++) state.players.set(`p${n}`, new PlayerState({ slot: n, name: `P${n}` }));
  state.phase = 'playing';
  sim.start(0, new Map([...state.players.keys()].map((k) => [k, perksOf(progress)])));
  const bots = [...state.players.keys()].map((k) => ({ k, bot: new Bot(k) }));
  while (state.phase === 'playing' && state.tick < TICK_RATE * 60 * 8) {
    for (const { k, bot } of bots) { bot.onFx(events, state.tick); sim.pushInput(k, bot.think(state)); }
    events = [];
    state.tick++;
    sim.tick();
  }
  return { phase: state.phase, zone: state.zone, seconds: Math.round(state.tick / TICK_RATE), lives: [...state.players.values()].map((p) => p.lives), state };
}

/**
 * A person rather than a machine: fires only part of the time, and half a second at a time does not see attacks or rewards coming.
 * Fights the boss of a world alone, again and again in the same room, until it falls or `tries` run out. Returns the attempts it took, or null.
 */
export function clumsyFight(world: Mission['world'], { fire, sees, tries, seed }: { fire: number; sees: number; tries: number; seed: number }): number | null {
  const i = WORLDS.findIndex((w) => w.id === world);
  const random = (n: number) => () => { n = (n * 48271) % 2147483647; return n / 2147483647; };
  const human = random(seed * 31337);
  const state = new GameState();
  Object.assign(state, { world, level: 5, solo: true });
  let events: Fx[] = [];
  const sim = new GameSim(state, WORLDS[i]!.levels[4]!, (e) => events.push(e), random(seed * 7919));
  state.players.set('p', new PlayerState({ slot: 0, name: 'P' }));
  const p = state.players.get('p')!;
  const perks = perksOf({ cleared: Object.fromEntries(WORLDS.slice(0, i).map((w) => [w.id, 5])), xp: 0 });
  const bot = new Bot('p');
  for (let attempt = 1; attempt <= tries; attempt++) {
    sim.start(99, new Map([['p', perks]]));
    state.phase = 'playing';
    let firing = true;
    let looking = true;
    for (let t = 0; state.phase === 'playing' && t < TICK_RATE * 60 * 7; t++) {
      if (t % 15 === 0) { firing = human() < fire; looking = human() < sees; }
      bot.onFx(looking ? events : [], state.tick);
      events = [];
      const input = bot.think(state);
      if (!firing) input[3] &= ~4;
      let far = 7;
      if (looking) state.pickups.forEach((k) => {
        const d = Math.hypot(k.x - p.x, k.z - p.z);
        if (d >= far || ((k.kind === 'heal' || k.kind === 'health') && p.hp >= 100)) return;
        far = d;
        input[1] = Math.round((100 * (k.x - p.x)) / (d || 1));
        input[2] = Math.round((100 * (k.z - p.z)) / (d || 1));
      });
      sim.pushInput('p', input);
      state.tick++;
      sim.tick();
      if (sim.cleared) return attempt;
    }
  }
  return null;
}
