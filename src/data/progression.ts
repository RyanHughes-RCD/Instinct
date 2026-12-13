// Progression numbers (DESIGN.md "Progression and economy"): tamer rank,
// creature level and Bond. Logic lives in src/game/progression.ts.

import type { DifficultyId } from './expeditions';

export const MAX_RANK = 10;
/** Total tamer XP needed to reach rank i + 1 (index 0 = rank 1). */
export const RANK_XP = [0, 100, 300, 600, 1000, 1600, 2400, 3400, 4600, 6000];

/** Tamer XP sources. Account XP comes from boss kills, first clears and first catches. */
export const TAMER_XP = {
  bossKill: { novice: 40, veteran: 80, heroic: 160, mythic: 320 } as Record<DifficultyId, number>,
  firstClear: { novice: 60, veteran: 150, heroic: 300, mythic: 600 } as Record<DifficultyId, number>,
  firstCatch: 25,
};

/** What each rank unlocks. Party sizes also need a first boss clear at a difficulty. */
export type RankMilestone = {
  rank: number;
  text: string;
  difficulty?: DifficultyId;
  partySize?: { size: number; needsClear: DifficultyId };
  gridCols?: 4;
  shop?: true;
  scoutingSlot?: true;
};

export const RANK_MILESTONES: RankMilestone[] = [
  { rank: 1, text: 'Party of 2, 3×3 grid, Unlock stage 1, Novice expeditions', difficulty: 'novice' },
  { rank: 2, text: 'Veteran expeditions, Unlock Shop', difficulty: 'veteran', shop: true },
  { rank: 3, text: 'Party of 3 (with a Veteran boss clear)', partySize: { size: 3, needsClear: 'veteran' } },
  { rank: 4, text: 'Unlock stage 4 (Afflictions), second Scouting slot', scoutingSlot: true },
  { rank: 5, text: '3×4 grid, Unlock stage 5 (Protection), Heroic expeditions', gridCols: 4, difficulty: 'heroic' },
  { rank: 6, text: 'Signals (2 channels)' },
  { rank: 7, text: 'Party of 4 (with a Heroic boss clear)', partySize: { size: 4, needsClear: 'heroic' } },
  { rank: 8, text: 'Mythic expeditions', difficulty: 'mythic' },
  { rank: 9, text: 'All 4 Signals' },
  { rank: 10, text: 'Party of 5 (with a Mythic boss clear)', partySize: { size: 5, needsClear: 'mythic' } },
];

/**
 * How each Unlock track stage is earned. Stages arrive in order: a stage whose
 * requirement is met still waits for every earlier stage.
 */
export const STAGE_REQUIREMENTS: Record<number, { rank?: number; bossClear?: DifficultyId }> = {
  1: {},
  2: { bossClear: 'novice' },
  3: { bossClear: 'veteran' },
  4: { rank: 4 },
  5: { rank: 5 },
  6: { rank: 6 },
  7: { bossClear: 'heroic' },
  8: { rank: 8 },
};

// ---------- creatures

export const MAX_LEVEL = 30;
/** XP to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
  return 10 + Math.floor(4 * Math.pow(level, 1.5));
}
/** XP an enemy is worth when beaten; bosses ×5 (as Seeds). */
export function enemyXp(level: number): number {
  return 8 + 4 * level;
}
export const BOSS_XP_MULT = 5;

export const MAX_BOND = 4;
/** Total Bond XP needed to reach Bond 1, 2, 3, 4. A won fight gives each creature that fought 1. */
export const BOND_XP = [0, 6, 16, 32, 56];
export const BOND_XP_PER_WIN = 1;
