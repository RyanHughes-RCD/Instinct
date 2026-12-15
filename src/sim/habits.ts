// Habit evaluation: Condition → Target → Action, checked top to bottom.
// Pure: reads the battle state, never mutates it and never rolls the RNG.

import { moveDef } from '../data/moves';
import { ACTION_PERMISSIONS } from '../data/roles';
import { targetDef } from '../data/targets';
import type { ActionId, Habit, MoveDef, SharedActionId, SignalId, StatusId, TargetId } from '../data/types';
import { byNearestColumn, coversRow, frontRow, frontmostRow, isAdjacent, meleeReachable, rearmostRow, ROWS } from './grid';
import { canAfford, spCostFor, unlimitedSp } from './passives';
import { byId, getStatus, hasStatus, hpPct, living, other, type BattleState, type CombatantState } from './state';

export type HabitCheck = { index: number; matched: boolean; reason: string };

export type Decision = {
  habitIndex: number | null;
  action: ActionId;
  target: TargetId;
  targetIds: string[];
  checked: HabitCheck[];
  /** All habit indices that would have fired, in order (used by Curious). */
  matches: Resolved[];
  notes: string[];
};

export type Resolved = { index: number; action: ActionId; target: TargetId; targetIds: string[]; habit: Habit };

const SHARED = new Set<string>(Object.keys(ACTION_PERMISSIONS));

export function isShared(action: ActionId): action is SharedActionId {
  return SHARED.has(action);
}

export function signalOf(action: ActionId): SignalId | null {
  return action.startsWith('emit_') ? (action.slice(5) as SignalId) : null;
}

/** Which side an action is aimed at. 'self' actions ignore other targets. */
export function actionSide(action: ActionId): 'self' | 'ally' | 'enemy' {
  if (isShared(action)) {
    switch (action) {
      case 'guard':
      case 'wait':
        return 'self';
      case 'taunt':
      case 'interrupt':
        return 'enemy';
      default:
        if (signalOf(action)) return 'self';
        return 'ally'; // swap, shield, cleanse
    }
  }
  const m = moveDef(action);
  return m ? m.side : 'enemy';
}

export function canUseAction(c: Pick<CombatantState, 'role' | 'subRole' | 'moves'> & { auto?: string }, action: ActionId): boolean {
  if (isShared(action)) {
    const p = ACTION_PERMISSIONS[action];
    return p.roles.includes(c.role) || p.subRoles.includes(c.subRole);
  }
  return c.moves.includes(action) || c.auto === action;
}

export function isBackRow(c: CombatantState): boolean {
  return frontRow(c) === ROWS - 1;
}

export function reachesAnyRow(c: CombatantState, m: MoveDef): boolean {
  return !!m.reachAny || c.subRole === 'skirmisher';
}

function pct(n: number): string {
  return `${Math.round(n)}%`;
}

// ---------------------------------------------------------------- conditions

export function checkCondition(actor: CombatantState, habit: Habit, s: BattleState): { ok: boolean; reason: string } {
  const allies = living(s, actor.side);
  const enemies = living(s, other(actor.side));
  const p = habit.param;
  const label = p === undefined ? habit.condition : `${habit.condition} ${p}`;
  const res = (ok: boolean, why: string) => ({ ok, reason: `${label}: ${ok} (${why})` });

  switch (habit.condition) {
    case 'always':
      return { ok: true, reason: 'always: true' };
    case 'self_hp_below': {
      const v = hpPct(actor);
      return res(v < Number(p), `me ${pct(v)}`);
    }
    case 'ally_hp_below': {
      const low = lowestPct(allies);
      return res(!!low && hpPct(low) < Number(p), low ? `lowest ally ${pct(hpPct(low))}` : 'no allies');
    }
    case 'enemy_hp_below': {
      const low = lowestPct(enemies);
      return res(!!low && hpPct(low) < Number(p), low ? `lowest enemy ${pct(hpPct(low))}` : 'no enemies');
    }
    case 'first_turn':
      return res(actor.turn === 1, `turn ${actor.turn}`);
    case 'turn_multiple': {
      const n = Number(p);
      return res(n > 0 && actor.turn % n === 0, `turn ${actor.turn}`);
    }
    case 'ally_fainted': {
      const n = s.fainted[actor.side];
      return res(n > 0, `${n} fainted`);
    }
    case 'ally_has_status': {
      const who = allies.find((a) => hasStatus(a, p as StatusId));
      return res(!!who, who ? `${who.name}` : 'none');
    }
    case 'enemy_has_status': {
      const who = enemies.find((a) => hasStatus(a, p as StatusId));
      return res(!!who, who ? `${who.name}` : 'none');
    }
    case 'self_no_status': {
      const has = hasStatus(actor, p as StatusId);
      return res(!has, has ? 'I have it' : 'I do not');
    }
    case 'enemy_charging': {
      const who = enemies.find((e) => e.charging);
      return res(!!who, who ? `${who.name}` : 'none');
    }
    case 'boss_present': {
      const who = enemies.some((e) => e.isBoss);
      return res(who, who ? 'yes' : 'no');
    }
    case 'sunder_at_least': {
      let best = 0;
      for (const a of allies) if (a !== actor) best = Math.max(best, getStatus(a, 'sunder')?.stacks ?? 0);
      return res(best >= Number(p), `most on another ally ${best}`);
    }
    case 'enemies_at_least':
      return res(enemies.length >= Number(p), `${enemies.length} standing`);
    case 'enemies_in_row': {
      let best = 0;
      for (let r = 0; r < ROWS; r++) best = Math.max(best, enemies.filter((e) => coversRow(e, r)).length);
      return res(best >= Number(p), `most in a row ${best}`);
    }
    case 'self_sp_at_least': {
      if (unlimitedSp(actor)) return res(true, 'unlimited SP');
      return res(actor.sp >= Number(p), `${actor.sp} SP`);
    }
    case 'heard_signal': {
      if (hasStatus(actor, 'silenced')) return { ok: false, reason: `${label}: false (Silenced)` };
      const heard = actor.heard.some((h) => h.signal === p);
      return res(heard, heard ? 'heard' : 'not heard');
    }
  }
}

function lowestPct(list: CombatantState[]): CombatantState | undefined {
  let best: CombatantState | undefined;
  for (const c of list) if (!best || hpPct(c) < hpPct(best)) best = c;
  return best;
}

// ---------------------------------------------------------------- targets

export function selectTarget(actor: CombatantState, target: TargetId, habit: Habit | null, s: BattleState): CombatantState[] {
  const allies = living(s, actor.side);
  const enemies = living(s, other(actor.side));
  switch (target) {
    case 'self':
      return [actor];
    case 'nearest_enemy': {
      const reach = meleeReachable(enemies, false);
      return reach.length ? [byNearestColumn(actor, reach)[0]] : [];
    }
    case 'enemy_frontline': {
      if (!enemies.length) return [];
      const r = frontmostRow(enemies);
      return enemies.filter((e) => coversRow(e, r));
    }
    case 'enemy_backline': {
      if (!enemies.length) return [];
      const r = rearmostRow(enemies);
      return enemies.filter((e) => coversRow(e, r));
    }
    case 'lowest_hp_enemy': {
      const l = lowestPct(enemies);
      return l ? [l] : [];
    }
    case 'highest_threat_enemy': {
      let best: CombatantState | undefined;
      for (const e of enemies) if (!best || Math.max(e.atk, e.mag) > Math.max(best.atk, best.mag)) best = e;
      return best ? [best] : [];
    }
    case 'charging_enemy': {
      const e = enemies.find((x) => x.charging);
      return e ? [e] : [];
    }
    case 'boss': {
      const e = enemies.find((x) => x.isBoss);
      return e ? [e] : [];
    }
    case 'last_attacker': {
      const e = actor.lastAttackerId ? byId(s, actor.lastAttackerId) : undefined;
      return e && e.alive && e.side !== actor.side ? [e] : [];
    }
    case 'lowest_hp_ally': {
      const l = lowestPct(allies);
      return l ? [l] : [];
    }
    case 'ally_with_status': {
      if (!habit || habit.condition !== 'ally_has_status') return [];
      const a = allies.find((x) => hasStatus(x, habit.param as StatusId));
      return a ? [a] : [];
    }
    case 'adjacent_allies':
      return allies.filter((a) => a !== actor && isAdjacent(actor, a));
    case 'all_allies':
      return allies;
    case 'signal_sender': {
      const wanted = habit && habit.condition === 'heard_signal' ? habit.param : undefined;
      const h = actor.heard.find((x) => wanted === undefined || x.signal === wanted);
      const a = h ? byId(s, h.senderId) : undefined;
      return a && a.alive ? [a] : [];
    }
  }
}

// ---------------------------------------------------------------- one habit

/** Try one habit. Returns the resolved action or the reason it was skipped. */
export function tryHabit(
  actor: CombatantState,
  habit: Habit,
  index: number,
  s: BattleState,
): { resolved: Resolved | null; reason: string } {
  if (!habit.enabled) return { resolved: null, reason: 'disabled' };
  const cond = checkCondition(actor, habit, s);
  if (!cond.ok) return { resolved: null, reason: cond.reason };
  const why = (r: string) => ({ resolved: null, reason: `${cond.reason}; ${r}` });

  const action = habit.action;
  if (!canUseAction(actor, action)) return why(`can't use ${action}`);
  const sig = signalOf(action);
  if (sig && hasStatus(actor, 'silenced')) return why('Silenced, cannot emit');
  const move = isShared(action) ? undefined : moveDef(action);
  if (move && move.range === 'melee' && isBackRow(actor)) return why('melee move from Back row');
  if (action === 'swap' && hasStatus(actor, 'rooted')) return why('Rooted, cannot Swap');
  if (!canAfford(actor, action)) return why(`needs ${spCostFor(actor, action)} SP, has ${actor.sp}`);

  const side = actionSide(action);
  const tdef = targetDef(habit.target);
  if (side === 'self' && habit.target !== 'self') return why(`${action} needs target self`);
  if (side === 'enemy' && tdef.kind !== 'enemy') return why(`${action} needs an enemy target`);
  if (side === 'ally' && tdef.kind !== 'ally') return why(`${action} needs an ally target`);

  let targets = selectTarget(actor, habit.target, habit, s);
  if (!targets.length) return why(`no ${habit.target}`);
  if (move && move.range === 'melee' && side === 'enemy' && !reachesAnyRow(actor, move)) {
    const reach = new Set(meleeReachable(living(s, other(actor.side)), false));
    targets = targets.filter((t) => reach.has(t));
    if (!targets.length) return why('target out of melee reach');
  }
  if (action === 'interrupt' && !targets.some((t) => t.charging)) return why('target is not Charging');
  if (action === 'cleanse' && !targets.some((t) => t.statuses.some((st) => isNegative(st.id)))) return why('nothing to Cleanse');
  if (action === 'swap' && habit.target !== 'self' && !targets.some((t) => isAdjacent(actor, t) && t.size.rows * t.size.cols === 1))
    return why('no adjacent ally to trade with');

  return {
    resolved: { index, action, target: habit.target, targetIds: targets.map((t) => t.id), habit },
    reason: `${cond.reason} → ${action}`,
  };
}

const NEGATIVE = new Set<StatusId>(['burned', 'poisoned', 'rooted', 'stunned', 'silenced', 'sunder', 'doom', 'exposed']);
export function isNegative(id: StatusId): boolean {
  return NEGATIVE.has(id);
}

// ---------------------------------------------------------------- Mimic

/** The Mimic mind's extra slot: a copy of the habit an ally fired most recently, adapted to this creature. */
export function mimicHabit(actor: CombatantState, s: BattleState): Habit | null {
  if (actor.mind !== 'mimic') return null;
  const last = s.lastFired[actor.side];
  if (!last || last.actorId === actor.id) return null;
  const h = { ...last.habit };
  if (canUseAction(actor, h.action)) return h;
  const src = moveDef(h.action);
  if (!src) return null;
  // Swap in this creature's own move of the same kind.
  const own = actor.moves.map((id) => moveDef(id)!).find((m) => m.side === src.side && (m.power > 0) === (src.power > 0));
  return own ? { ...h, action: own.id } : null;
}

// ---------------------------------------------------------------- the list

/**
 * The default when no habit fires: the free auto-attack on nearest_enemy (a
 * ranged auto falls back to the nearest enemy by column), else Guard.
 * Creatures with unlimited SP (enemies) may also fall back to their other moves.
 */
export function defaultDecision(actor: CombatantState, s: BattleState): Resolved {
  const order = unlimitedSp(actor) ? [actor.auto, ...actor.moves.filter((m) => m !== actor.auto)] : [actor.auto];
  for (const id of order) {
    const m = moveDef(id);
    if (!m || m.side !== 'enemy' || m.chargeTurns) continue;
    const h: Habit = { condition: 'always', target: 'nearest_enemy', action: id, enabled: true };
    let r = tryHabit(actor, h, -1, s).resolved;
    if (!r && m.range === 'ranged') {
      // Ranged default from anywhere: nearest enemy by column.
      const enemies = living(s, other(actor.side));
      if (enemies.length) r = { index: -1, action: id, target: 'nearest_enemy', targetIds: [byNearestColumn(actor, enemies)[0].id], habit: h };
    }
    if (r) return r;
  }
  const g: Habit = { condition: 'always', target: 'self', action: 'guard', enabled: true };
  return { index: -1, action: 'guard', target: 'self', targetIds: [actor.id], habit: g };
}

export function evaluateHabits(actor: CombatantState, s: BattleState): Decision {
  const checked: HabitCheck[] = [];
  const matches: Resolved[] = [];
  const list = [...actor.habits];
  const mimic = mimicHabit(actor, s);
  if (mimic) list.push(mimic);
  list.forEach((h, i) => {
    const { resolved, reason } = tryHabit(actor, h, i, s);
    const isMimic = mimic && i === list.length - 1;
    checked.push({ index: i, matched: !!resolved, reason: isMimic ? `Mimic copy · ${reason}` : reason });
    if (resolved) matches.push(resolved);
  });
  if (matches.length) {
    const m = matches[0];
    const notes = mimic && m.index === list.length - 1 ? ['Mimic copied an ally habit'] : [];
    return { habitIndex: m.index, action: m.action, target: m.target, targetIds: m.targetIds, checked, matches, notes };
  }
  const d = defaultDecision(actor, s);
  return { habitIndex: null, action: d.action, target: d.target, targetIds: d.targetIds, checked, matches, notes: [d.action === actor.auto ? 'no habit matched → auto-attack' : 'no habit matched → default'] };
}
