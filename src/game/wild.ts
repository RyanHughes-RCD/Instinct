// Eggs from expeditions and scouting, Wild Habits, and the preview fight
// shown before hatching. Deterministic: every roll comes from a seed.

import { abilityMoves, autoMoveOf } from '../data/spellpower';
import { DUMMY_PARTY, DUMMY_SEED } from '../data/practice';
import { moveDef } from '../data/moves';
import type { EnemyTypeId } from '../data/expeditions';
import { blueprint } from '../data/registry';
import type { Habit } from '../data/types';
import {
  EGG_CHANCE_PCT, EGG_CREATURE_PCT, EGG_RARITY_PCT, EGG_TIERS, HATCH_RARITY_PCT, PREVIEW_TICKS, SHINY_ONE_IN, type EggTier,
  WILD_BIOMES, WILD_HABIT_POOL, WILD_HABIT_PCT } from '../data/wild';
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
  /** Skews the creature's rarity; shown while the creature is hidden. Missing on eggs from before Dec 2026. */
  eggRarity?: EggTier;
  /** Sets the hatch level (HATCH_RARITY_SHARE). Missing on old eggs: they hatch at the flat 70%. */
  hatchRarity?: EggTier;
  from: EnemyTypeId | 'scout' | 'banner';
  foundAt: number;
  /** Set while it sits in the Hatchery. */
  hatchAt?: number;
};

export type EggRoll = Omit<Egg, 'id' | 'foundAt'>;

const ALL_UNLOCKED: UnlockState = { stage: MAX_STAGE, partySize: 5, gridCols: 4, fineParams: true };

function pickTier(r: RngState, pct: Record<EggTier, number>, allowed: EggTier[] = EGG_TIERS): EggTier {
  const total = allowed.reduce((a, t) => a + pct[t], 0);
  let roll = nextFloat(r) * total;
  for (const t of allowed) {
    roll -= pct[t];
    if (roll < 0) return t;
  }
  return allowed[allowed.length - 1];
}

export function rollEggRarity(r: RngState): EggTier {
  return pickTier(r, EGG_RARITY_PCT);
}

export function rollHatchRarity(r: RngState): EggTier {
  return pickTier(r, HATCH_RARITY_PCT);
}

/** The creature inside an egg: its rarity skewed by the egg's, then any species of that rarity in the list. */
function pickSpecies(r: RngState, list: string[], egg: EggTier): string | null {
  const byTier = (t: EggTier) => list.filter((id) => blueprint(id).rarity === t);
  const present = EGG_TIERS.filter((t) => byTier(t).length > 0);
  if (!present.length) return null;
  const pool = byTier(pickTier(r, EGG_CREATURE_PCT[egg], present));
  return pool[Math.min(pool.length - 1, Math.floor(nextFloat(r) * pool.length))];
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

/** A wild egg from a biome: egg rarity, the creature inside, its Wild Habit and shiny rolls, and hatch rarity. */
export function rollWild(r: RngState, species: string[], level: number, from: Egg['from']): EggRoll | null {
  const eggRarity = rollEggRarity(r);
  const speciesId = pickSpecies(r, species, eggRarity);
  if (!speciesId) return null;
  const shiny = nextFloat(r) * SHINY_ONE_IN < 1;
  const carries = shiny || nextFloat(r) * 100 < WILD_HABIT_PCT;
  const wildHabit = carries ? wildHabitFor(speciesId, r) ?? undefined : undefined;
  const hatchRarity = rollHatchRarity(r);
  return { speciesId, level: Math.max(1, level), shiny, from, eggRarity, hatchRarity, ...(wildHabit ? { wildHabit } : {}) };
}

/** After a won encounter: maybe an egg from the biome (15%, or 25% after a boss). */
export function rollEncounterEgg(r: RngState, type: EnemyTypeId, level: number, boss: boolean): EggRoll | null {
  const pct = boss ? EGG_CHANCE_PCT.boss : EGG_CHANCE_PCT.fight;
  if (nextFloat(r) * 100 >= pct) return null;
  return rollWild(r, WILD_BIOMES[type], level, type);
}

/** Whether the egg still hides its creature: every unhatched egg except banner pulls, which were revealed on the pull. */
export function eggHidden(egg: Pick<Egg, 'from'>): boolean {
  return egg.from !== 'banner';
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
