// Party placement rules for the grid editor. Pure functions over plain data.

import { autoMoveOf, knownMoves } from '../data/spellpower';
import { moveDef } from '../data/moves';
import { blueprint } from '../data/registry';
import type { Cell, CreatureInstance } from '../data/types';
import { validateHabit } from './habitRules';
import { toInstance } from './progression';
import type { OwnedCreature, PartySlot } from './roster';
import type { UnlockState } from './unlocks';

export const GRID_ROWS = 3;

export function cellKey(c: Cell): string {
  return `${c.row},${c.col}`;
}

export function inGrid(c: Cell, u: UnlockState): boolean {
  return c.row >= 0 && c.row < GRID_ROWS && c.col >= 0 && c.col < u.gridCols;
}

export type PlaceResult = { party: PartySlot[]; error?: string };

/**
 * Put `uid` on `cell`. Moving a placed creature onto another one swaps them;
 * dropping a benched creature onto an occupied cell sends the occupant to the bench.
 */
export function placeCreature(party: PartySlot[], uid: string, cell: Cell, u: UnlockState): PlaceResult {
  if (!inGrid(cell, u)) return { party, error: 'That cell is locked' };
  const from = party.find((p) => p.uid === uid);
  const occupant = party.find((p) => p.cell.row === cell.row && p.cell.col === cell.col);
  if (occupant && occupant.uid === uid) return { party };
  if (from) {
    return {
      party: party.map((p) =>
        p.uid === uid ? { uid, cell: { ...cell } } : occupant && p.uid === occupant.uid ? { uid: p.uid, cell: { ...from.cell } } : p,
      ),
    };
  }
  if (occupant) return { party: party.map((p) => (p.uid === occupant.uid ? { uid, cell: { ...cell } } : p)) };
  if (party.length >= u.partySize) return { party, error: `Party is full (${party.length}/${u.partySize})` };
  return { party: [...party, { uid, cell: { ...cell } }] };
}

export function removeCreature(party: PartySlot[], uid: string): PartySlot[] {
  return party.filter((p) => p.uid !== uid);
}

/** Drop creatures that no longer fit after the grid or party size shrinks. */
export function fitParty(party: PartySlot[], u: UnlockState): PartySlot[] {
  return party.filter((p) => inGrid(p.cell, u)).slice(0, u.partySize);
}

/**
 * Battle-ready instances. Habits that are locked or invalid at the creature's
 * cell are switched off, so the editor's "can't fire here" warning holds in the fight.
 */
export function toInstances(party: PartySlot[], roster: OwnedCreature[], u: UnlockState): CreatureInstance[] {
  return party.map((p) => toInstance(roster.find((r) => r.uid === p.uid)!, p.cell, u));
}

/** Common mistakes the grid editor warns about. */
export function partyWarnings(party: PartySlot[], roster: OwnedCreature[], u: UnlockState): string[] {
  const out: string[] = [];
  if (!party.length) return ['Place at least one creature'];
  if (!party.some((p) => p.cell.row === 0)) out.push('No creature in the Front row: enemies will reach your back line');
  for (const p of party) {
    const c = roster.find((r) => r.uid === p.uid)!;
    const sp = blueprint(c.speciesId);
    if (p.cell.row === GRID_ROWS - 1) {
      const moves = knownMoves(sp).map((id) => moveDef(id)!);
      const usable = moves.some((m) => m.range === 'ranged');
      if (!usable) out.push(`${sp.name} is in the Back row but only has melee moves`);
      else if (moveDef(autoMoveOf(sp))?.range === 'melee') out.push(`${sp.name}'s auto-attack is melee, so it can't auto-attack from the Back row`);
    }
    const bad = c.habits.filter((h) => h.enabled && validateHabit(c.speciesId, p.cell, h, u).length > 0).length;
    if (bad) out.push(`${sp.name} has ${bad} habit${bad > 1 ? 's' : ''} that can't fire here`);
  }
  return out;
}
