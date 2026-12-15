// Balance harness: plays whole expeditions at every difficulty with the team
// DESIGN.md recommends for each enemy type, using only the habit pieces a
// player would have unlocked when they first reach that difficulty.
// Used by tests/balance.test.ts and scripts/balance.ts.

import { DIFFICULTIES, ENEMY_TYPES, difficulty, type DifficultyId, type EnemyTypeId } from '../src/data/expeditions';
import { EVOLVE_LEVEL } from '../src/data/evolutions';
import { moveDef } from '../src/data/moves';
import { blueprint } from '../src/data/registry';
import { abilityMoves } from '../src/data/spellpower';
import type { Cell, CreatureInstance, Habit } from '../src/data/types';
import { catchUp, startExpedition, type ExpeditionState } from '../src/game/expedition';
import { actionStage, conditionStage, targetStage } from '../src/game/unlocks';
import { slotsFor } from '../src/sim/state';

/** The unlock stage a player has when they first reach each difficulty (rank and earlier clears). */
export const ENTRY_STAGE: Record<DifficultyId, number> = { novice: 1, veteran: 2, heroic: 5, mythic: 8 };

/** Recommended creatures per enemy type, in the order they join as the party cap grows. */
export const TEAMS: Record<string, string[]> = {
  // M8: Brutes reward "two tanks, taunt swaps, healers"; with Mends costing SP, the fifth slot is a second healer.
  brutes: ['cragling', 'sporeling', 'bramblehorn', 'emberwyrm', 'driplet'],
  swarm: ['cragling', 'sporeling', 'grimskull', 'emberwyrm', 'driplet'],
  arcanists: ['bramblehorn', 'sporeling', 'mantiss', 'echobat', 'emberwyrm'],
  undead: ['cragling', 'sporeling', 'wispwick', 'riptusk', 'driplet'],
};

/** Novice is played with the starting pair: Cragling and the chosen starter. */
export const NOVICE_STARTERS = ['emberwyrm', 'sporeling', 'mantiss'];

const H = (condition: Habit['condition'], target: Habit['target'], action: string, param?: number | string): Habit =>
  ({ condition, target, action, ...(param !== undefined ? { param } : {}), enabled: true });

/**
 * Each species' habits in priority order. `answer` marks the boss answers from
 * DESIGN.md, so a run can be measured with and without them.
 */
const LIBRARY: Record<string, (Habit & { answer?: true })[]> = {
  // M8: abilities cost spellpower for the whole run, so these lists spend it on
  // answers, emergencies and the boss, and let free auto-attacks do the rest.
  cragling: [
    { ...H('sunder_at_least', 'boss', 'taunt', 3), answer: true },
    H('ally_hp_below', 'enemy_frontline', 'taunt', 35),
    H('self_hp_below', 'self', 'harden', 40),
  ],
  bramblehorn: [
    { ...H('sunder_at_least', 'boss', 'taunt', 3), answer: true },
    { ...H('enemy_charging', 'charging_enemy', 'interrupt'), answer: true },
    H('self_hp_below', 'self', 'thorn_hide', 40),
  ],
  ossuary_hound: [
    { ...H('sunder_at_least', 'boss', 'taunt', 3), answer: true },
    H('self_hp_below', 'self', 'guard', 40),
  ],
  sporeling: [
    { ...H('ally_has_status', 'ally_with_status', 'cleanse', 'doom'), answer: true },
    H('ally_hp_below', 'lowest_hp_ally', 'mend', 55),
    H('always', 'lowest_hp_enemy', 'spore_pop'),
  ],
  driplet: [
    { ...H('ally_has_status', 'ally_with_status', 'cleanse', 'doom'), answer: true },
    H('ally_hp_below', 'lowest_hp_ally', 'bubble', 60),
    H('always', 'lowest_hp_enemy', 'droplet'),
  ],
  grimskull: [
    { ...H('enemies_in_row', 'enemy_frontline', 'soul_flare', 3), answer: true },
    H('always', 'lowest_hp_enemy', 'hex_bolt'),
  ],
  emberwyrm: [
    H('boss_present', 'boss', 'inferno'),
    H('always', 'lowest_hp_enemy', 'flame_spit'),
  ],
  mantiss: [
    H('boss_present', 'boss', 'backline_pounce'),
    H('always', 'enemy_backline', 'scythe_dash'),
  ],
  echobat: [
    { ...H('enemy_charging', 'charging_enemy', 'screech'), answer: true },
    H('always', 'lowest_hp_enemy', 'wing_buffet'),
  ],
  wispwick: [
    { ...H('ally_has_status', 'ally_with_status', 'cleanse', 'doom'), answer: true },
    H('always', 'lowest_hp_enemy', 'flicker'),
  ],
  riptusk: [H('always', 'lowest_hp_enemy', 'gore')],
  pyrrhox: [H('boss_present', 'boss', 'blaze_rush'), H('always', 'lowest_hp_enemy', 'claw')],
};

const unlockedAt = (h: Habit, stage: number) =>
  conditionStage(h.condition) <= stage && targetStage(h.target) <= stage && actionStage(h.action) <= stage;

const isMelee = (id: string) => ['tank'].includes(blueprint(id).role) || ['striker', 'skirmisher'].includes(blueprint(id).subRole);

/** A party for an expedition: tanks and melee in the Front row, the rest in the Back. */
export function teamFor(
  type: EnemyTypeId, diff: DifficultyId, level: number,
  opts: { answers?: boolean; stage?: number; duo?: boolean; starter?: string; greedy?: boolean } = {},
): CreatureInstance[] {
  const d = difficulty(diff);
  const stage = opts.stage ?? ENTRY_STAGE[diff];
  const cap = opts.duo ? 2 : d.partyCap;
  const ids = diff === 'novice' && !opts.stage ? ['cragling', opts.starter ?? 'emberwyrm'] : TEAMS[type].slice(0, cap);
  const front: Cell[] = [0, 1, 2, 3].slice(0, d.gridCols).map((col) => ({ row: 0, col }));
  const back: Cell[] = [0, 1, 2, 3].slice(0, d.gridCols).map((col) => ({ row: 2, col }));
  const mid: Cell[] = [0, 1, 2, 3].slice(0, d.gridCols).map((col) => ({ row: 1, col }));
  return ids.map((id, i) => {
    const cell = isMelee(id) ? front.shift() ?? mid.shift()! : back.shift() ?? mid.shift()!;
    let habits = (LIBRARY[id] ?? []).filter((h) => (opts.answers ?? true) || !h.answer).filter((h) => unlockedAt(h, stage))
      .map(({ answer: _a, ...h }) => h);
    if (opts.greedy) habits = [...greedyHabits(id).filter((h) => unlockedAt(h, stage)), ...habits];
    const inst: CreatureInstance = { uid: `b${i}-${id}`, speciesId: id, level, cell, habits, evolved: level >= EVOLVE_LEVEL };
    const pinned = blueprint(id).instinct ? 1 : 0;
    return { ...inst, habits: habits.slice(0, Math.max(0, slotsFor(inst) - pinned)) };
  });
}

/**
 * The M8 "spam" player: every creature fires its signature ability whenever it
 * can (healers top everyone up at 90%), instead of saving spellpower.
 */
function greedyHabits(id: string): Habit[] {
  const sp = blueprint(id);
  const out: Habit[] = [];
  for (const m of abilityMoves(sp).map((x) => moveDef(x)!)) {
    if (m.side === 'ally' && m.effects.some((e) => e.type === 'heal')) out.push(H('ally_hp_below', 'lowest_hp_ally', m.id, 90));
    else if (m.side === 'enemy' && m.power > 0) out.push(H('always', m.range === 'melee' ? 'nearest_enemy' : 'lowest_hp_enemy', m.id));
  }
  return out;
}

export type RunStats = { runs: number; clears: number; avgCleared: number; bossReached: number };

/** Plays `runs` expeditions (seeds 1..runs) and counts clears. */
export function measure(type: EnemyTypeId, diff: DifficultyId, party: CreatureInstance[], runs: number, opts: { duo?: boolean; now?: number } = {}): RunStats {
  let clears = 0, cleared = 0, bossReached = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const e = startExpedition({ type, difficulty: diff, duo: !!opts.duo, autoRepeat: false }, party, seed * 7919, opts.now ?? 0);
    if (typeof e === 'string') throw new Error(e);
    const r = catchUp(e as ExpeditionState, (opts.now ?? 0) + 9 * 90_000).state;
    if (r.completed) clears++;
    cleared += r.encountersCleared;
    if (r.resolved >= 9) bossReached++;
  }
  return { runs, clears, avgCleared: cleared / runs, bossReached };
}

export const MVP_TYPES = ENEMY_TYPES.filter((t) => t.mvp).map((t) => t.id);
export const LEVEL_POINTS = (diff: DifficultyId) => {
  const d = difficulty(diff);
  // Players keep levelling past Novice's band before its boss, so "high" there is 6.
  return { low: d.levels[0], boss: d.bossLevel, high: diff === 'novice' ? 6 : d.levels[1] };
};
export { DIFFICULTIES };
