// Spellpower bookkeeping and species passives that don't need the action code.
// Pure and deterministic like the rest of src/sim/.

import { SHARED_SP, actionSpCost } from '../data/spellpower';
import { moveDef } from '../data/moves';
import type { ActionId, LegendaryId, SharedActionId } from '../data/types';
import { frontRow } from './grid';
import { getStatus, hasStatus, type BattleState, type CombatantState } from './state';

export function unlimitedSp(c: Pick<CombatantState, 'spMax'>): boolean {
  return c.spMax < 0;
}

/** An ability is anything but the auto-attack and the free shared actions (Guard, Swap, Wait, Signals). */
export function isAbility(c: Pick<CombatantState, 'auto'>, action: ActionId): boolean {
  if (action === c.auto) return false;
  if (action in SHARED_SP) return SHARED_SP[action as SharedActionId] > 0;
  return true;
}

export function hasLegendary(c: Pick<CombatantState, 'gear'>, id: LegendaryId): boolean {
  return !!c.gear?.legendaries.includes(id);
}

/** The ability's cost after gear: a Thrift rune and Ember Heart (charged moves) each take 1 off, never below 1. */
export function gearCost(c: Pick<CombatantState, 'auto' | 'gear'>, action: ActionId): number {
  const base = actionSpCost(action, c.auto);
  if (base <= 0 || !c.gear) return base;
  let cost = base;
  if (c.gear.runes[action] === 'thrift') cost -= 1;
  if (hasLegendary(c, 'ember_heart') && moveDef(action)?.chargeTurns) cost -= 1;
  return Math.max(1, cost);
}

/** What this action would cost this creature right now (Kindled's free casts included). */
export function spCostFor(c: CombatantState, action: ActionId): number {
  if (unlimitedSp(c)) return 0;
  const base = gearCost(c, action);
  if (base > 0 && c.passive?.type === 'free_casts' && c.passiveUses < c.passive.count) return 0;
  return base;
}

/** Can the creature pay for this action? */
export function canAfford(c: CombatantState, action: ActionId): boolean {
  return unlimitedSp(c) || c.sp >= spCostFor(c, action);
}

/** Pay for an action. Returns the note to log, if any. */
export function spend(c: CombatantState, action: ActionId): string | null {
  if (unlimitedSp(c) || !isAbility(c, action)) return null;
  const base = gearCost(c, action);
  if (base > 0 && c.passive?.type === 'free_casts' && c.passiveUses < c.passive.count) {
    c.passiveUses += 1;
    return 'Kindled: free cast';
  }
  if (base <= 0) return null;
  c.sp = Math.max(0, c.sp - base);
  return `−${base} SP (${c.sp}/${c.spMax})`;
}

/** Restore SP, up to the cap. Returns how much was gained. */
export function giveSp(c: CombatantState, n: number): number {
  if (unlimitedSp(c) || !c.alive || n <= 0) return 0;
  const before = c.sp;
  c.sp = Math.min(c.spMax, c.sp + n);
  return c.sp - before;
}

/** Start-of-battle passives: Bedrock, Bramble Coat, Ambush, Wind-Up. Applied once in createState. */
export function applyBattleStart(s: BattleState): void {
  for (const c of s.combatants) {
    const p = c.passive;
    if (!p) continue;
    switch (p.type) {
      case 'start_shield': {
        const v = Math.max(1, Math.floor((c.maxHp * p.pctMaxHp) / 100));
        const sh = getStatus(c, 'shielded');
        if (sh) sh.value = Math.max(sh.value, v);
        else c.statuses.push({ id: 'shielded', turns: null, stacks: 1, value: v });
        break;
      }
      case 'start_status':
        if (!hasStatus(c, p.status)) c.statuses.push({ id: p.status, turns: p.turns, stacks: 1, value: 0, sourceId: c.id });
        break;
      case 'opening_charge':
        c.charge += p.amount;
        break;
      case 'battle_start_sp':
        giveSp(c, p.sp);
        break;
    }
  }
}

/** Attacker-side damage multiplier from its passive. */
export function attackerPassiveMult(attacker: CombatantState, target: CombatantState, isAuto: boolean): number {
  const p = attacker.passive;
  if (!p) return 1;
  switch (p.type) {
    case 'bonus_vs_status':
      return hasStatus(target, p.status) ? 1 + p.pct / 100 : 1;
    case 'boss_bonus':
      return target.isBoss ? 1 + p.pct / 100 : 1;
    case 'last_stand':
      return (attacker.hp / attacker.maxHp) * 100 < p.belowPct ? 1 + p.pct / 100 : 1;
    case 'row_bonus':
      return frontRow(target) === p.row ? 1 + p.pct / 100 : 1;
    case 'every_nth_auto':
      return isAuto && attacker.autos > 0 && attacker.autos % p.n === 0 ? p.mult : 1;
    default:
      return 1;
  }
}

/** Target-side damage multiplier from its passive. */
export function targetPassiveMult(target: CombatantState): number {
  return target.passive?.type === 'damage_reduction' ? 1 - target.passive.pct / 100 : 1;
}
