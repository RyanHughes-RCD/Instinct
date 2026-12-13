// The Den (DESIGN.md "The Den: the hub"): stations, capacity and costs.

import type { Rarity } from './types';

export type StationId = 'training' | 'hearth' | 'scouting' | 'hatchery';

export type StationDef = {
  id: StationId;
  name: string;
  text: string;
  startSlots: number;
  maxSlots: number;
  /** Seeds to buy the next slot, given the slots owned now. */
  upgradeCost: (slots: number) => number;
};

export const STATIONS: StationDef[] = [
  {
    id: 'training', name: 'Training Grounds', startSlots: 2, maxSlots: 6, upgradeCost: (n) => 150 * n,
    text: 'Passive XP: 50% of what the active party earns, split across trainees',
  },
  {
    id: 'hearth', name: 'Bond Hearth', startSlots: 1, maxSlots: 3, upgradeCost: (n) => 250 * n,
    text: 'Passive Bond XP, so slots unlock without deploying a creature',
  },
  {
    id: 'scouting', name: 'Scouting Board', startSlots: 1, maxSlots: 3, upgradeCost: (n) => 300 * n,
    text: 'Send 1–2 benched creatures on a 1, 4 or 8 hour scout for Seeds and eggs. Same-family pairs return 25% more',
  },
  {
    id: 'hatchery', name: 'Hatchery', startSlots: 2, maxSlots: 4, upgradeCost: (n) => 200 * n,
    text: 'Hatches eggs (50 Seeds and 5 minutes)',
  },
];

export const TRAINING_SHARE = 0.5;
/** Bond Hearth: 1 Bond XP per creature every this many ms. */
export const HEARTH_BOND_MS = 4 * 60 * 1000;

export const HATCH_COST = 50;
export const HATCH_MS = 5 * 60 * 1000;
/** Hatched level: this share of the average level of your top 5 creatures (at least the egg's level). */
export const HATCH_LEVEL_SHARE = 0.7;
export const HATCH_BOND = 1;
/** Unhatched eggs you can hold; more drops are sold for Seeds. */
export const EGG_CAP = 12;
export const EXTRA_EGG_SEEDS = 30;

export const DEN_CAPACITY = { start: 30, max: 100, step: 10, cost: (capacity: number) => 10 * capacity };
export const RELEASE_SEEDS: Record<Rarity, number> = { common: 20, rare: 50, epic: 120, boss: 0 };
/** Training: 1 level for a benched creature costs this × its level. */
export const TRAIN_COST_PER_LEVEL = 50;

export const SCOUT_HOURS = [1, 4, 8];
export const SCOUT_SEEDS_PER_HOUR = 40;
/** Chance per scout-hour of bringing back an egg (percent). */
export const SCOUT_EGG_PCT_PER_HOUR = 30;
export const SCOUT_FAMILY_BONUS = 0.25;
export const SCOUT_MAX_CREATURES = 2;
