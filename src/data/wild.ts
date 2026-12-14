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

export const RARITY_WEIGHT: Record<Rarity, number> = { common: 6, rare: 3, epic: 1, boss: 0 };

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
