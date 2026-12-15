// Static habit validation and picker options for the Habit Editor.
// Pure: works from species data and the unlock state, not from a battle.

import { actionSpCost, autoMoveOf } from '../data/spellpower';
import { knownMoves } from '../data/spellpower';
import { SHARED_ACTIONS, sharedActionDef } from '../data/actions';
import { CONDITIONS, type ConditionDef } from '../data/conditions';
import { moveDef } from '../data/moves';
import { blueprint } from '../data/registry';
import { STATUSES } from '../data/statuses';
import { TARGETS, targetDef } from '../data/targets';
import type { ActionId, Cell, ConditionId, Habit, SignalId, SpeciesDef, TargetId } from '../data/types';
import { actionSide, canUseAction } from '../sim/habits';
import { actionStage, conditionStage, isUnlocked, lockReason, MAX_STAGE, SIGNAL_STAGE, targetStage, type UnlockState } from './unlocks';

export type OptionState = 'ok' | 'invalid' | 'locked';
export type Option<T extends string> = { id: T; label: string; state: OptionState; reason?: string; detail?: string };

export const SIGNALS: SignalId[] = ['rally', 'charging', 'open', 'retreat'];
const BACK_ROW = 2;

export function actionLabel(id: ActionId): string {
  return sharedActionDef(id)?.name ?? moveDef(id)?.name ?? id;
}

export function conditionLabel(c: ConditionId, param?: number | string): string {
  const def = CONDITIONS.find((x) => x.id === c);
  if (!def) return c;
  if (param === undefined) return def.label;
  const p = String(param);
  return def.label.replace(/\bX%/, `${p}%`).replace(/\bN\b/, p).replace(/\bS\b/, cap(p));
}

export function targetLabel(t: TargetId): string {
  return targetDef(t).label;
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** The actions a species may ever use: its moves, then role-allowed shared actions. */
export function actionsFor(sp: SpeciesDef): ActionId[] {
  return [...knownMoves(sp), ...SHARED_ACTIONS.map((a) => a.id).filter((id) => canUseAction(sp, id))];
}

export function defaultParam(def: ConditionDef): number | string | undefined {
  switch (def.param) {
    case 'percent':
      return 50;
    case 'count':
      return def.id === 'sunder_at_least' ? 3 : def.id === 'enemies_in_row' ? 3 : 2;
    case 'turns':
      return 3;
    case 'status':
      return def.id === 'self_no_status' ? 'guarding' : 'taunting';
    case 'signal':
      return 'rally';
    default:
      return undefined;
  }
}

/** Values the parameter picker offers for a condition. */
export function paramChoices(def: ConditionDef, u: UnlockState): Option<string>[] {
  switch (def.param) {
    case 'percent':
    case 'count':
    case 'turns': {
      const [lo, hi] = def.range ?? [1, 5];
      const step = def.param === 'percent' && u.fineParams ? 5 : def.step ?? 1;
      const out: Option<string>[] = [];
      for (let v = lo; v <= hi; v += step) out.push({ id: String(v), label: def.param === 'percent' ? `${v}%` : String(v), state: 'ok' });
      return out;
    }
    case 'status':
      return STATUSES.map((s) => ({ id: s.id, label: s.name, state: 'ok' as const, detail: s.description }));
    case 'signal':
      return SIGNALS.map((sig) => {
        const reason = lockReason(SIGNAL_STAGE[sig], u);
        return { id: sig, label: cap(sig), state: reason ? ('locked' as const) : ('ok' as const), reason: reason ?? undefined };
      });
    default:
      return [];
  }
}

function sideProblem(action: ActionId, target: TargetId): string | null {
  const side = actionSide(action);
  const kind = targetDef(target).kind;
  if (side === 'self' && target !== 'self') return `${actionLabel(action)} only targets itself`;
  if (side === 'enemy' && kind !== 'enemy') return `${actionLabel(action)} needs an enemy target`;
  if (side === 'ally' && kind !== 'ally') return `${actionLabel(action)} needs an ally target`;
  return null;
}

/**
 * Problems that make a habit unusable for this creature. Empty = valid.
 * `ignoreLocks` is for a creature's own Wild Habit, which works before its pieces are unlocked.
 */
export function validateHabit(speciesId: string, cell: Cell | null, habit: Habit, u: UnlockState, ignoreLocks = false): string[] {
  const sp = blueprint(speciesId);
  const out: string[] = [];
  if (!ignoreLocks) {
    const cLock = lockReason(conditionStage(habit.condition), u, habit.condition);
    if (cLock) out.push(`Condition locked. ${cLock}`);
    const tLock = lockReason(targetStage(habit.target), u, habit.target);
    if (tLock) out.push(`Target locked. ${tLock}`);
    const aLock = lockReason(actionStage(habit.action), u, habit.action);
    if (aLock) out.push(`${actionLabel(habit.action)} locked. ${aLock}`);
  }
  if (!canUseAction(sp, habit.action)) out.push(`${sp.name} can't use ${actionLabel(habit.action)}`);
  const side = sideProblem(habit.action, habit.target);
  if (side) out.push(side);
  const m = moveDef(habit.action);
  if (m && m.range === 'melee' && cell && cell.row === BACK_ROW) out.push(`${m.name} is melee and can't be used from the Back row`);
  const def = CONDITIONS.find((c) => c.id === habit.condition)!;
  if (def.param) {
    const choices = paramChoices(def, ignoreLocks ? { ...u, fineParams: true, stage: MAX_STAGE } : u);
    const hit = choices.find((c) => c.id === String(habit.param));
    if (!hit) out.push('Pick a value for the condition');
    else if (hit.state === 'locked') out.push(`Signal ${habit.param} is locked`);
  }
  if (habit.target === 'ally_with_status' && habit.condition !== 'ally_has_status') out.push('"Ally with status" needs the condition "An ally has status S"');
  if (habit.target === 'signal_sender' && habit.condition !== 'heard_signal') out.push('"Signal sender" needs the condition "Signal S was emitted"');
  return out;
}

export function conditionOptions(u: UnlockState): Option<ConditionId>[] {
  return sortOptions(
    CONDITIONS.map((c) => {
      const reason = lockReason(c.stage, u, c.id);
      return { id: c.id, label: c.label, state: reason ? 'locked' : 'ok', reason: reason ?? undefined };
    }),
  );
}

export function targetOptions(habit: Habit, u: UnlockState): Option<TargetId>[] {
  return sortOptions(
    TARGETS.map((t) => {
      const lock = lockReason(t.stage, u, t.id);
      if (lock) return { id: t.id, label: t.label, state: 'locked', reason: lock };
      const bad =
        sideProblem(habit.action, t.id) ??
        (t.id === 'ally_with_status' && habit.condition !== 'ally_has_status' ? 'Needs "An ally has status S"' : null) ??
        (t.id === 'signal_sender' && habit.condition !== 'heard_signal' ? 'Needs "Signal S was emitted"' : null);
      return { id: t.id, label: t.label, state: bad ? 'invalid' : 'ok', reason: bad ?? undefined };
    }),
  );
}

export function actionOptions(speciesId: string, cell: Cell | null, u: UnlockState): Option<ActionId>[] {
  const sp = blueprint(speciesId);
  return sortOptions(
    actionsFor(sp).map((id) => {
      const lock = lockReason(actionStage(id), u, id);
      const m = moveDef(id);
      const cost = actionSpCost(id, autoMoveOf(sp));
      const price = id === autoMoveOf(sp) ? 'Auto-attack · free' : cost ? `${cost} SP` : 'Free';
      const detail = `${price} · ${m ? moveDetail(id) : sharedActionDef(id)?.description ?? ''}`;
      if (lock) return { id, label: actionLabel(id), state: 'locked', reason: lock, detail };
      // Changing the action may fix the target automatically, so only the Back-row rule greys it out.
      if (m && m.range === 'melee' && cell && cell.row === BACK_ROW)
        return { id, label: actionLabel(id), state: 'invalid', reason: 'Melee move: not from the Back row', detail };
      return { id, label: actionLabel(id), state: 'ok', detail };
    }),
  );
}

export function moveDetail(id: string): string {
  const m = moveDef(id);
  if (!m) return '';
  const parts: string[] = [];
  if (m.power) parts.push(`Power ${m.power}`);
  parts.push(m.range === 'melee' ? (m.reachAny ? 'Melee (any row)' : 'Melee') : 'Ranged');
  if (m.shape !== 'single') parts.push(cap(m.shape));
  if (m.chargeTurns) parts.push(`${m.chargeTurns}-turn charge`);
  for (const e of m.effects) {
    if (e.type === 'status') parts.push(cap(e.status) + (e.chance ? ` ${Math.round(e.chance * 100)}%` : ''));
    else if (e.type === 'heal') parts.push(`Heal ${e.power}`);
    else if (e.type === 'shield') parts.push(`Shield ${e.amount}`);
    else if (e.type === 'charge_gift') parts.push(`+${e.amount} charge`);
    else if (e.type === 'interrupt') parts.push('Interrupt');
    else if (e.type === 'strip_buff') parts.push('Strips a buff');
    else if (e.type === 'pull_front') parts.push('Pulls to Front');
  }
  parts.push(cap(m.element));
  return parts.join(' · ');
}

/** After the action changes, keep the target if it still fits, otherwise pick a sensible one. */
export function fitTarget(habit: Habit, u: UnlockState): TargetId {
  if (!sideProblem(habit.action, habit.target)) return habit.target;
  const side = actionSide(habit.action);
  const prefs: TargetId[] = side === 'self' ? ['self'] : side === 'ally' ? ['lowest_hp_ally', 'self'] : ['nearest_enemy', 'lowest_hp_enemy'];
  return prefs.find((t) => isUnlocked(t, targetStage(t), u)) ?? prefs[0];
}

function sortOptions<T extends string>(list: Option<T>[]): Option<T>[] {
  const rank = { ok: 0, invalid: 1, locked: 2 } as const;
  return list.map((o, i) => ({ o, i })).sort((a, b) => rank[a.o.state] - rank[b.o.state] || a.i - b.i).map((x) => x.o);
}
