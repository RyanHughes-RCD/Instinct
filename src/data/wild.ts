// Wild creatures and catching (DESIGN.md "Unlocks, catching and extraction").
// Each expedition type's biome has its own catchable species; eggs drop after
// won encounters.

import type { EnemyTypeId } from './expeditions';
import type { Habit, Rarity } from './types';

/** Catchable species per biome (9 each since M7); every species lives somewhere. */
export const WILD_BIOMES: Record<EnemyTypeId, string[]> = {
  brutes: ['cragling', 'bramblehorn', 'pyrrhox', 'riptusk', 'ossuary_hound', 'geodeshell', 'moldmaw', 'thunderwyvern', 'kettlebrute'],
  swarm: ['cindermite', 'mantiss', 'sporeling', 'grimskull', 'thornvine', 'glassfly', 'lunamoth', 'glowcap_snail', 'magmoss'],
  arcanists: ['wispwick', 'emberwyrm', 'hushfin', 'echobat', 'mantiss', 'frostdrake', 'stormote', 'cogscarab', 'lunahare'],
  undead: ['ossuary_hound', 'grimskull', 'driplet', 'wispwick', 'mimicrate', 'vertebrake', 'ribcrab', 'krakling', 'kitsuneko'],
  constructs: [],
  tricksters: [],
};

/**
 * Every egg drops with two independent rarities (Dec 2026):
 * - its egg rarity, which skews the odds of the creature inside (any tier can hatch from any egg);
 * - its hatch rarity, which sets the level it hatches at.
 * The creature stays hidden until it hatches.
 */
export type EggTier = Exclude<Rarity, 'boss'>;
export const EGG_TIERS: EggTier[] = ['common', 'rare', 'epic'];
/** Odds of each egg rarity, in percent. */
export const EGG_RARITY_PCT: Record<EggTier, number> = { common: 60, rare: 30, epic: 10 };
/** Odds of the creature's rarity inside each egg rarity, in percent. */
export const EGG_CREATURE_PCT: Record<EggTier, Record<EggTier, number>> = {
  common: { common: 70, rare: 25, epic: 5 },
  rare: { common: 30, rare: 55, epic: 15 },
  epic: { common: 10, rare: 30, epic: 60 },
};
/** Odds of each hatch rarity, in percent. */
export const HATCH_RARITY_PCT: Record<EggTier, number> = { common: 60, rare: 30, epic: 10 };
/**
 * Share of the top-5 average level an egg hatches at, by hatch rarity.
 * The weighted mean is 0.7, the old flat catch-up share, so pacing holds.
 */
export const HATCH_RARITY_SHARE: Record<EggTier, number> = { common: 0.6, rare: 0.8, epic: 1.0 };

/** Percent chance of an egg after a won fight / a won boss fight. */
export const EGG_CHANCE_PCT = { fight: 15, boss: 25 };
/** Percent of wild creatures that carry a Wild Habit. */
export const WILD_HABIT_PCT = 10;
/** 1 in this many is a shiny variant, which always carries a Wild Habit. */
export const SHINY_ONE_IN = 100;

/**
 * Wild Habits: the first entry that a species can use is the one it carries.
 * `move:0` and `move:1` mean the species' first and second move. Pieces may
 * be ones the player hasn't unlocked; extracting unlocks them account-wide.
 */
export const WILD_HABIT_POOL: Habit[] = [
  { condition: 'enemy_charging', target: 'charging_enemy', action: 'interrupt', enabled: true },
  { condition: 'ally_has_status', param: 'doom', target: 'ally_with_status', action: 'cleanse', enabled: true },
  { condition: 'ally_hp_below', param: 25, target: 'enemy_frontline', action: 'taunt', enabled: true },
  { condition: 'enemies_in_row', param: 3, target: 'enemy_frontline', action: 'move:1', enabled: true },
  { condition: 'enemy_hp_below', param: 30, target: 'lowest_hp_enemy', action: 'move:0', enabled: true },
  { condition: 'boss_present', target: 'boss', action: 'move:1', enabled: true },
  { condition: 'turn_multiple', param: 3, target: 'highest_threat_enemy', action: 'move:1', enabled: true },
  { condition: 'ally_fainted', target: 'last_attacker', action: 'move:0', enabled: true },
  { condition: 'self_hp_below', param: 30, target: 'self', action: 'guard', enabled: true },
];

/** Preview fight: the wild creature alone against the training dummies. */
export const PREVIEW_TICKS = 120;
