// Spellpower (DESIGN.md "Auto-attacks, abilities and spellpower"): auto-attacks
// are free, abilities cost SP, and SP lasts the whole expedition.

import { moveDef } from './moves';
import { subRoleDef } from './roles';
import type { ActionId, SharedActionId, SpeciesDef } from './types';

/** SP cost of each shared action. */
export const SHARED_SP: Record<SharedActionId, number> = {
  guard: 0,
  swap: 0,
  wait: 0,
  emit_rally: 0,
  emit_charging: 0,
  emit_open: 0,
  emit_retreat: 0,
  taunt: 1,
  shield: 1,
  interrupt: 1,
  cleanse: 1,
};

export const SPELLPOWER = {
  /** +1 spell capacity at each of these levels. */
  capLevels: [5, 10, 15, 20, 25, 30],
  /** SP every standing creature gets back after a won encounter. */
  afterWin: 1,
  /** Percent of spell capacity a Rest stop restores. */
  restPct: 50,
  /** Attunement: +1 spell capacity per rank. */
  attuneMax: 5,
  /** Seeds for the next rank = attuneCost × that rank. */
  attuneCost: 150,
  /** Auto-attacks by the player's creatures deal this multiple of the move's normal damage. */
  autoMult: 1.5,
  /** Bosses and enemies have unlimited SP; stored as this sentinel. */
  unlimited: -1,
};

/** The species' auto-attack: `auto`, or its first move. */
export function autoMoveOf(sp: Pick<SpeciesDef, 'auto' | 'moves'>): string {
  return sp.auto ?? sp.moves[0];
}

/** Every move the species can use, auto-attack first. */
export function knownMoves(sp: Pick<SpeciesDef, 'auto' | 'moves'>): string[] {
  const auto = autoMoveOf(sp);
  return [auto, ...sp.moves.filter((m) => m !== auto)];
}

/** Moves that are abilities (everything but the auto-attack). */
export function abilityMoves(sp: Pick<SpeciesDef, 'auto' | 'moves'>): string[] {
  const auto = autoMoveOf(sp);
  return sp.moves.filter((m) => m !== auto);
}

/** Default SP cost of a move used as an ability, when the move doesn't set `sp`. */
export function moveSpCost(id: string): number {
  const m = moveDef(id);
  if (!m) return 0;
  if (m.sp !== undefined) return m.sp;
  if (m.chargeTurns) return Math.min(4, 2 + m.chargeTurns);
  if (m.shape !== 'single') return 3;
  return 2;
}

/** SP cost of an action for a creature whose auto-attack is `auto`. */
export function actionSpCost(action: ActionId, auto: string): number {
  if (action === auto) return 0;
  if (action in SHARED_SP) return SHARED_SP[action as SharedActionId];
  return moveSpCost(action);
}

/** Spell capacity at a level, before Attunement. */
export function baseSpellCap(sp: Pick<SpeciesDef, 'spellCap' | 'subRole'>, level: number): number {
  const base = sp.spellCap ?? subRoleDef(sp.subRole)?.spellCap ?? 0;
  return base + SPELLPOWER.capLevels.filter((l) => level >= l).length;
}

/** Seeds for the next Attunement rank, or null at the max. */
export function attuneCost(rank: number): number | null {
  return rank >= SPELLPOWER.attuneMax ? null : SPELLPOWER.attuneCost * (rank + 1);
}
