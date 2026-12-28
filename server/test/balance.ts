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
