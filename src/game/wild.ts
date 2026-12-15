// Eggs from expeditions and scouting, Wild Habits, and the preview fight
// shown before hatching. Deterministic: every roll comes from a seed.

import { abilityMoves, autoMoveOf } from '../data/spellpower';
import { DUMMY_PARTY, DUMMY_SEED } from '../data/practice';
import { moveDef } from '../data/moves';
import type { EnemyTypeId } from '../data/expeditions';
import { blueprint } from '../data/registry';
import type { Habit } from '../data/types';
import { EGG_CHANCE_PCT, PREVIEW_TICKS, RARITY_WEIGHT, SHINY_ONE_IN, WILD_BIOMES, WILD_HABIT_POOL, WILD_HABIT_PCT } from '../data/wild';
import { nextFloat, type RngState } from '../sim/rng';
import { validateHabit } from './habitRules';
import type { ReplaySource } from './replay';
import { defaultHabits } from './roster';
import { MAX_STAGE, type UnlockState } from './unlocks';

export type Egg = {
  id: string;
  speciesId: string;
  /** The level of the fight it came from; it hatches at least this high. */
  level: number;
  wildHabit?: Habit;
  shiny: boolean;
  from: EnemyTypeId | 'scout' | 'banner';
  foundAt: number;
  /** Set while it sits in the Hatchery. */
  hatchAt?: number;
};

export type EggRoll = Omit<Egg, 'id' | 'foundAt'>;

const ALL_UNLOCKED: UnlockState = { stage: MAX_STAGE, partySize: 5, gridCols: 4, fineParams: true };

function pickSpecies(r: RngState, list: string[]): string | null {
  const weighted = list.map((id) => ({ id, w: RARITY_WEIGHT[blueprint(id).rarity] })).filter((x) => x.w > 0);
  const total = weighted.reduce((a, x) => a + x.w, 0);
  if (!total) return null;
  let roll = nextFloat(r) * total;
  for (const x of weighted) {
    roll -= x.w;
    if (roll < 0) return x.id;
  }
  return weighted[weighted.length - 1].id;
}

/** The Wild Habit a species would carry: the first pool entry it can use, whatever is unlocked. */
export function wildHabitFor(speciesId: string, r: RngState): Habit | null {
  const sp = blueprint(speciesId);
  const start = Math.floor(nextFloat(r) * WILD_HABIT_POOL.length);
  for (let k = 0; k < WILD_HABIT_POOL.length; k++) {
    const base = WILD_HABIT_POOL[(start + k) % WILD_HABIT_POOL.length];
    // move:0 is the auto-attack, move:1 the first ability (its signature).
    const action = base.action === 'move:0' ? autoMoveOf(sp) : base.action.startsWith('move:') ? abilityMoves(sp)[Number(base.action.slice(5)) - 1] : base.action;
    if (!action) continue;
    const habit: Habit = { ...base, action };
    if (validateHabit(speciesId, null, habit, ALL_UNLOCKED).length === 0) return habit;
  }
  return null;
}

/** A wild creature of a biome, with its Wild Habit and shiny rolls. */
export function rollWild(r: RngState, species: string[], level: number, from: Egg['from']): EggRoll | null {
  const speciesId = pickSpecies(r, species);
  if (!speciesId) return null;
  const shiny = nextFloat(r) * SHINY_ONE_IN < 1;
  const carries = shiny || nextFloat(r) * 100 < WILD_HABIT_PCT;
  const wildHabit = carries ? wildHabitFor(speciesId, r) ?? undefined : undefined;
  return { speciesId, level: Math.max(1, level), shiny, from, ...(wildHabit ? { wildHabit } : {}) };
}

/** After a won encounter: maybe an egg from the biome (15%, or 25% after a boss). */
export function rollEncounterEgg(r: RngState, type: EnemyTypeId, level: number, boss: boolean): EggRoll | null {
  const pct = boss ? EGG_CHANCE_PCT.boss : EGG_CHANCE_PCT.fight;
  if (nextFloat(r) * 100 >= pct) return null;
  return rollWild(r, WILD_BIOMES[type], level, type);
}

/** The habits a wild creature fights with: its Wild Habit, then sensible defaults. */
export function wildHabits(egg: Pick<Egg, 'speciesId' | 'wildHabit'>): Habit[] {
  const base = defaultHabits(blueprint(egg.speciesId), MAX_STAGE);
  return egg.wildHabit ? [{ ...egg.wildHabit }, ...base] : base;
}

/** "Watch a short preview fight": the wild creature against the training dummies. */
export function previewSource(egg: Egg): ReplaySource {
  const sp = blueprint(egg.speciesId);
  const ranged = moveDef(autoMoveOf(sp))?.range === 'ranged';
  return {
    title: `Wild ${sp.name}${egg.shiny ? ' ✦' : ''} · preview`,
    party: [{ uid: 'wild', speciesId: egg.speciesId, level: egg.level, cell: { row: ranged ? 2 : 0, col: 1 }, habits: wildHabits(egg) }],
    enemies: DUMMY_PARTY,
    seed: DUMMY_SEED,
    rules: {},
    maxTicks: PREVIEW_TICKS,
    readOnly: true,
  };
}
