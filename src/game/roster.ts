// Owned creatures. A new game starts from a starter pick (onboarding.ts);
// `startingRoster()` is the M2 sandbox (one of each MVP species at level 12),
// still used by tests and the Tamer tab's dev tools.

import { moveDef } from '../data/moves';
import { knownMoves } from '../data/spellpower';
import { SPECIES } from '../data/species';
import type { Cell, GearSlot, Habit, SpeciesDef } from '../data/types';
import { BOND_XP } from '../data/progression';
import type { GearItem, SocketedRune } from './loot';
import { DEFAULT_UNLOCKS } from './unlocks';

export type OwnedCreature = {
  uid: string;
  speciesId: string;
  level: number;
  /** XP into the current level. */
  xp: number;
  bond: number;
  /** Total Bond XP (Bond level follows from it). */
  bondXp: number;
  habits: Habit[];
  evolved?: boolean;
  /** Slots lost to Wild Habit extraction. */
  slotsLost?: number;
  /** Attunement ranks: +1 spell capacity each (Den, Seeds). */
  attune?: number;
  /** A habit it was caught with; works even if its pieces are locked. Extract to unlock them. */
  wildHabit?: Habit;
  shiny?: boolean;
  /** The Den station it is assigned to. */
  station?: 'training' | 'hearth' | 'scouting';
  /** Equipped gear by slot, and runes socketed into its abilities (M9). */
  gear?: Partial<Record<GearSlot, GearItem>>;
  runes?: SocketedRune[];
};

export function newCreature(uid: string, speciesId: string, level: number, bond: number, habits: Habit[]): OwnedCreature {
  return { uid, speciesId, level, xp: 0, bond, bondXp: BOND_XP[Math.min(bond, BOND_XP.length - 1)], habits };
}
export type PartySlot = { uid: string; cell: Cell };

export const START_LEVEL = 12;

/** A simple starting habit list built from the species' own moves that are unlocked at `stage`. */
export function defaultHabits(sp: SpeciesDef, stage = DEFAULT_UNLOCKS.stage): Habit[] {
  const moves = knownMoves(sp).map((id) => moveDef(id)!).filter((m) => m.stage <= stage);
  const out: Habit[] = [];
  const support = moves.find((m) => m.side === 'ally' && m.effects.some((e) => e.type === 'heal' || e.type === 'shield'));
  if (support && sp.role === 'support') out.push({ condition: 'ally_hp_below', param: 60, target: 'lowest_hp_ally', action: support.id, enabled: true });
  const attack = moves.find((m) => m.side === 'enemy' && m.power > 0 && !m.chargeTurns) ?? moves.find((m) => m.side === 'enemy');
  if (attack) out.push({ condition: 'always', target: 'nearest_enemy', action: attack.id, enabled: true });
  return out;
}

export function startingRoster(): OwnedCreature[] {
  return SPECIES.map((sp) => newCreature(`c-${sp.id}`, sp.id, START_LEVEL, 4, defaultHabits(sp)));
}

/**
 * Starting layout. Cragling starts in the Back row on purpose: its attack is
 * melee and its passive only works in Front, so the first fix a player makes
 * is moving it to the Front row.
 */
export function startingParty(): PartySlot[] {
  return [
    { uid: 'c-bramblehorn', cell: { row: 0, col: 0 } },
    { uid: 'c-cragling', cell: { row: 2, col: 1 } },
    { uid: 'c-sporeling', cell: { row: 2, col: 2 } },
  ];
}
