// Banners and Moonstones (DESIGN.md "Banners and pulls", M10). Rates, pity,
// costs and how Moonstones are earned. The earning amounts are tuned down
// from DESIGN.md's table so a fresh save reaches its first 10-pull in about a
// week rather than an afternoon; see DECISIONS.md (M10) and `npm run economy`.

import type { DifficultyId } from './expeditions';
import type { GearRarity } from './gear';
import type { LegendaryId, Rarity } from './types';
import { WILD_BIOMES } from './wild';
import { SPECIES } from './species';

export const PULL_COST = { one: 100, ten: 900 };

export const CREATURE_BANNER = {
  /** Percent per rarity; they sum to 100. */
  rates: { common: 70, rare: 25, epic: 5 } as Record<Exclude<Rarity, 'boss'>, number>,
  /** Share of Epic results that are the featured Epic. */
  featuredShare: 0.5,
  /** The 60th pull without an Epic is an Epic. */
  pity: 60,
};

export const GEAR_BANNER = {
  rates: { uncommon: 60, rare: 32, legendary: 8 } as Partial<Record<GearRarity, number>>,
  featuredShare: 0.5,
  pity: 40,
  /** An Uncommon result is a rune this often (percent), so runes can be pulled too. */
  runePct: 25,
};

/** Every species a pull can give: the wild pool, so banners add variety, never bosses or evolved forms. */
export const BANNER_SPECIES: string[] = [...new Set(Object.values(WILD_BIOMES).flat())];
export const BANNER_EPICS: string[] = BANNER_SPECIES.filter((id) => SPECIES.find((s) => s.id === id)?.rarity === 'epic');

export const MOONSTONES = {
  /** First boss clear per difficulty. DESIGN.md: 300 / 500 / 800 / 1,200. */
  firstClear: { novice: 100, veteran: 150, heroic: 250, mythic: 400 } as Record<DifficultyId, number>,
  /** Per boss kill, for the first `dailyBossKills` kills per difficulty each day. DESIGN.md: 20–60 per kill, uncapped. */
  dailyBoss: { novice: 10, veteran: 25, heroic: 40, mythic: 60 } as Record<DifficultyId, number>,
  dailyBossKills: 3,
  /** First catch of a species (an egg hatching into a new Bestiary entry). DESIGN.md: 50. */
  firstCatch: 25,
  dayMs: 24 * 60 * 60 * 1000,
};

/** Essence from releasing a duplicate creature (one whose species you own another of). */
export const ESSENCE_RELEASE: Record<Rarity, number> = { common: 10, rare: 25, epic: 60, boss: 0 };
/** Attunement paid in Essence: this many per next rank (Seeds cost is 150 × next rank). */
export const ESSENCE_ATTUNE_PER_RANK = 15;

/** The Legendaries the gear banner can feature (all of them). */
export type FeaturedPick = { epic: string; legendary: LegendaryId };
