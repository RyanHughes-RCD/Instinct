// Progression rules: tamer rank, the unlocks it drives, creature XP, Bond and
// evolution. Pure functions over plain data.

import { EVOLUTIONS, EVOLVE_LEVEL } from '../data/evolutions';
import type { DifficultyId } from '../data/expeditions';
import {
  BOND_XP, MAX_BOND, MAX_LEVEL, MAX_RANK, RANK_MILESTONES, RANK_XP, STAGE_REQUIREMENTS, xpToNext,
} from '../data/progression';
import { SHOP_ITEMS } from '../data/unlocks';
import type { CreatureInstance, Habit } from '../data/types';
import { slotCapOf, slotsFor, speciesOf } from '../sim/state';
import { validateHabit } from './habitRules';
import { loadoutOf } from './loot';
import type { OwnedCreature, PartySlot } from './roster';
import { MAX_STAGE, type UnlockState } from './unlocks';

export type Tamer = { rank: number; xp: number; seeds: number };
export type BossClears = Record<string, DifficultyId[]>;

// ---------------------------------------------------------------- tamer rank

export function rankFor(xp: number): number {
  let rank = 1;
  for (let i = 0; i < RANK_XP.length; i++) if (xp >= RANK_XP[i]) rank = i + 1;
  return Math.min(MAX_RANK, rank);
}

/** XP into the current rank and the XP the next rank needs (null at max rank). */
export function rankProgress(xp: number): { rank: number; into: number; need: number | null } {
  const rank = rankFor(xp);
  if (rank >= MAX_RANK) return { rank, into: xp - RANK_XP[MAX_RANK - 1], need: null };
  return { rank, into: xp - RANK_XP[rank - 1], need: RANK_XP[rank] - RANK_XP[rank - 1] };
}

export function addTamerXp(t: Tamer, xp: number): { tamer: Tamer; ranksGained: number } {
  const total = t.xp + xp;
  const rank = rankFor(total);
  return { tamer: { ...t, xp: total, rank }, ranksGained: rank - t.rank };
}

/** Has any boss been cleared at this difficulty? */
export function clearedAt(clears: BossClears, d: DifficultyId): boolean {
  return Object.values(clears).some((list) => list.includes(d));
}

// ---------------------------------------------------------------- unlocks

export type UnlockSources = { tamer: Tamer; bossClears: BossClears; extraUnlocks: string[]; shop: string[] };

/** The Unlock track stage: stages arrive in order, each once its requirement is met. */
export function stageFor(src: Pick<UnlockSources, 'tamer' | 'bossClears'>): number {
  let stage = 1;
  for (let s = 2; s <= MAX_STAGE; s++) {
    const req = STAGE_REQUIREMENTS[s];
    if (req.rank && src.tamer.rank < req.rank) break;
    if (req.bossClear && !clearedAt(src.bossClears, req.bossClear)) break;
    stage = s;
  }
  return stage;
}

export function partySizeFor(src: Pick<UnlockSources, 'tamer' | 'bossClears'>): number {
  let size = 2;
  for (const m of RANK_MILESTONES) {
    if (!m.partySize || src.tamer.rank < m.rank) continue;
    if (clearedAt(src.bossClears, m.partySize.needsClear)) size = Math.max(size, m.partySize.size);
  }
  return size;
}

export function deriveUnlocks(src: UnlockSources): UnlockState {
  const gridCols = RANK_MILESTONES.some((m) => m.gridCols && src.tamer.rank >= m.rank) ? 4 : 3;
  const bought = SHOP_ITEMS.filter((i) => src.shop.includes(i.id));
  return {
    stage: stageFor(src),
    partySize: partySizeFor(src),
    gridCols,
    extra: [...new Set([...src.extraUnlocks, ...bought.flatMap((i) => i.unlocks ?? [])])].sort(),
    fineParams: bought.some((i) => i.fineParams),
  };
}

/** Why a difficulty can't be started yet, or null. */
export function difficultyLock(rank: number, d: DifficultyId): string | null {
  const m = RANK_MILESTONES.find((x) => x.difficulty === d);
  return m && rank < m.rank ? `Reach tamer rank ${m.rank}` : null;
}

export function shopOpen(rank: number): boolean {
  return RANK_MILESTONES.some((m) => m.shop && rank >= m.rank);
}

export function scoutingBonusSlots(rank: number): number {
  return RANK_MILESTONES.filter((m) => m.scoutingSlot && rank >= m.rank).length;
}

// ---------------------------------------------------------------- creatures

export function bondFor(bondXp: number): number {
  let b = 0;
  for (let i = 0; i <= MAX_BOND; i++) if (bondXp >= BOND_XP[i]) b = i;
  return b;
}

/** Add XP, levelling up as far as it goes (max level 30). */
export function addCreatureXp(c: OwnedCreature, xp: number): { creature: OwnedCreature; levels: number } {
  let level = c.level;
  let into = c.xp + Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL && into >= xpToNext(level)) {
    into -= xpToNext(level);
    level += 1;
  }
  if (level >= MAX_LEVEL) into = 0;
  return { creature: { ...c, level, xp: into }, levels: level - c.level };
}

export function addBondXp(c: OwnedCreature, n: number): { creature: OwnedCreature; bonds: number } {
  const bondXp = Math.min(BOND_XP[MAX_BOND], c.bondXp + n);
  const bond = bondFor(bondXp);
  return { creature: { ...c, bondXp, bond }, bonds: bond - c.bond };
}

export function canEvolve(c: OwnedCreature): boolean {
  return !c.evolved && c.level >= EVOLVE_LEVEL && !!EVOLUTIONS[c.speciesId];
}

export function evolve(c: OwnedCreature): OwnedCreature {
  return canEvolve(c) ? { ...c, evolved: true } : c;
}

export function displayName(c: Pick<OwnedCreature, 'speciesId' | 'evolved'>): string {
  return speciesOf(c).name;
}

/** Habit slots this creature has now, and the most it can reach with full Bond. */
export function slotInfo(c: OwnedCreature): { slots: number; cap: number } {
  return { slots: slotsFor({ ...instanceBase(c), cell: { row: 0, col: 0 } }), cap: slotCapOf(c) };
}

function instanceBase(c: OwnedCreature): Omit<CreatureInstance, 'cell'> {
  return {
    uid: c.uid, speciesId: c.speciesId, level: c.level, bond: c.bond, evolved: c.evolved, slotsLost: c.slotsLost,
    ...(c.attune ? { attune: c.attune } : {}),
    ...(loadoutOf(c) ? { gear: loadoutOf(c) } : {}),
    habits: [],
  };
}

/** The creature's habit list for battle: its Wild Habit (if any) first, then its own habits. */
export function battleHabits(c: OwnedCreature, cell: PartySlot['cell'], u: UnlockState): Habit[] {
  const own = c.habits.map((h) => ({ ...h, enabled: h.enabled && validateHabit(c.speciesId, cell, h, u).length === 0 }));
  if (!c.wildHabit) return own;
  const w = c.wildHabit;
  return [{ ...w, enabled: w.enabled && validateHabit(c.speciesId, cell, w, u, true).length === 0 }, ...own];
}

/** A battle instance for an owned creature at a cell. */
export function toInstance(c: OwnedCreature, cell: PartySlot['cell'], u: UnlockState): CreatureInstance {
  return { ...instanceBase(c), habits: battleHabits(c, cell, u), cell: { ...cell } };
}
