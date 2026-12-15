// runBattle: the tick loop. Pure and deterministic: same inputs + seed → same result.

import { CHARGE_TO_ACT, MAX_TICKS } from '../data/elements';
import { BOND_NUMBERS } from '../data/families';
import { moveDef } from '../data/moves';
import { STATUS_NUMBERS } from '../data/statuses';
import type { ActionId, BattleRules, CreatureInstance, SignalId } from '../data/types';
import { emitSignal, faint, heal, newCtx, performAction, releaseCharge, startCharging, takeDamage, type TargetResult, type TurnCtx } from './actions';
import { onTurnStart } from './bossMechanics';
import { evaluateHabits, isShared, signalOf, tryHabit, type HabitCheck, type Resolved } from './habits';
import { giveSp, isAbility, spend, unlimitedSp } from './passives';
import { chance } from './rng';
import {
  createState, getStatus, hasStatus, living, restore, snapshot, stateHash,
  type BattleSnapshot, type BattleState, type CombatantState, type Side,
} from './state';

export type LogEvent = {
  tick: number;
  actorId: string;
  habitIndex: number | null;
  habitsChecked: HabitCheck[];
  action: ActionId;
  targetIds: string[];
  results: TargetResult[];
  signalsEmitted: SignalId[];
  notes: string[];
  stateHash: string;
  /** Marks for the replay timeline. */
  bossMechanic?: boolean;
};

export type BattleResult = {
  winner: Side;
  ticks: number;
  log: LogEvent[];
  snapshots: BattleSnapshot[];
  finalState: BattleState;
  timedOut: boolean;
  /** With opts.frames: frames[0] is the start, frames[i + 1] is the state right after log[i]. */
  frames?: Frame[];
};

export type BattleOpts = {
  maxTicks?: number;
  /** Battle-wide rules such as Mythic affixes. */
  rules?: BattleRules;
  startFrom?: BattleSnapshot;
  snapshotEvery?: number;
  /** Record a compact view of the board after every event (for the battle view). Doesn't affect the result. */
  frames?: boolean;
};

export type FrameUnit = {
  id: string;
  hp: number;
  maxHp: number;
  /** Spellpower and cap; spMax −1 = unlimited. */
  sp: number;
  spMax: number;
  alive: boolean;
  cell: { row: number; col: number };
  statuses: { id: string; stacks: number; value: number }[];
  charging: string | null;
  tauntedBy: string | null;
};
export type Frame = { tick: number; units: FrameUnit[] };

export function captureFrame(s: BattleState): Frame {
  return {
    tick: s.tick,
    units: s.combatants.map((c) => ({
      id: c.id,
      hp: c.hp,
      maxHp: c.maxHp,
      sp: c.sp,
      spMax: c.spMax,
      alive: c.alive,
      cell: { ...c.cell },
      statuses: c.statuses.map((st) => ({ id: st.id, stacks: st.stacks, value: st.value })),
      charging: c.charging ? c.charging.moveId : null,
      tauntedBy: c.tauntedBy,
    })),
  };
}

const STUBBORN_CHANCE = 0.15;
const CURIOUS_CHANCE = 0.1;

export function effectiveSpd(s: BattleState, c: CombatantState): number {
  let spd = c.spd;
  if (hasStatus(c, 'rooted')) spd *= 1 - STATUS_NUMBERS.rootedSpd;
  if (s.bonds[c.side].includes('wildfang') && c.turn < BOND_NUMBERS.wildfangTurns) spd *= 1 + BOND_NUMBERS.wildfangSpd;
  return Math.max(1, Math.floor(spd));
}

function checkWinner(s: BattleState): void {
  if (s.winner) return;
  if (living(s, 'enemy').length === 0) s.winner = 'player';
  else if (living(s, 'player').length === 0) s.winner = 'enemy';
}

/** Start-of-turn upkeep: damage over time, then every timed status ticks down. Returns whether the creature is stunned. */
function upkeep(s: BattleState, ctx: TurnCtx, c: CombatantState): boolean {
  const stunned = hasStatus(c, 'stunned');
  const burned = getStatus(c, 'burned');
  if (burned) {
    const d = Math.max(1, Math.floor(Math.min(c.maxHp, STATUS_NUMBERS.dotHpCap) * STATUS_NUMBERS.burnedPct));
    ctx.notes.push(`Burned −${d}`);
    takeDamage(s, ctx, c, d, 'Burned');
  }
  const poison = getStatus(c, 'poisoned');
  if (poison && c.alive) {
    const d = Math.max(1, Math.floor(Math.min(c.maxHp, STATUS_NUMBERS.dotHpCap) * STATUS_NUMBERS.poisonedPct * poison.stacks));
    ctx.notes.push(`Poisoned ×${poison.stacks} −${d}`);
    takeDamage(s, ctx, c, d, 'Poisoned');
  }
  if (!c.alive) return false;
  if (c.passive?.type === 'regen') {
    const got = heal(s, ctx, c, Math.max(1, Math.floor((c.maxHp * c.passive.pctMaxHp) / 100)));
    if (got > 0) ctx.notes.push(`Molten Core +${got}`);
  }
  let doomed = false;
  for (const st of c.statuses) {
    if (st.turns === null) continue;
    st.turns -= 1;
    if (st.id === 'doom' && st.turns <= 0) doomed = true;
  }
  const expired = c.statuses.filter((st) => st.turns !== null && st.turns <= 0);
  c.statuses = c.statuses.filter((st) => st.turns === null || st.turns > 0);
  for (const st of expired) {
    if (st.id === 'taunting') for (const x of s.combatants) if (x.tauntedBy === c.id) x.tauntedBy = null;
  }
  if (doomed) {
    const pct = c.side === 'player' ? s.rules.doomDamagePct : undefined;
    if (pct === undefined) faint(s, ctx, c, 'Doom');
    else takeDamage(s, ctx, c, Math.max(1, Math.floor((c.maxHp * pct) / 100)), 'Doom');
  }
  return stunned;
}

/** Stubborn: use the strongest damaging move on nearest_enemy, ignoring habits. */
function stubbornChoice(actor: CombatantState, s: BattleState): Resolved | null {
  const moves = actor.moves
    .map((id) => moveDef(id)!)
    .filter((m) => m.side === 'enemy' && m.power > 0)
    .sort((a, b) => b.power - a.power);
  for (const m of moves) {
    const r = tryHabit(actor, { condition: 'always', target: 'nearest_enemy', action: m.id, enabled: true }, -1, s).resolved;
    if (r) return r;
  }
  return null;
}

/** Static Build and Wellspring: every Nth auto-attack restores 1 SP. */
function autoSpPassive(s: BattleState, ctx: TurnCtx, actor: CombatantState): void {
  const p = actor.passive;
  if (!ctx.auto || p?.type !== 'auto_sp' || actor.autos % p.every !== 0) return;
  let who: CombatantState | undefined = actor;
  if (p.who === 'ally') {
    const pool = living(s, actor.side).filter((a) => !unlimitedSp(a) && a.sp < a.spMax);
    who = pool.sort((a, b) => a.sp / a.spMax - b.sp / b.spMax || a.index - b.index)[0];
  }
  if (who && giveSp(who, 1)) ctx.notes.push(`${p.who === 'ally' ? 'Wellspring' : 'Static Build'}: ${who.name} +1 SP`);
}

function act(s: BattleState, actor: CombatantState, log: LogEvent[]): void {
  const ctx = newCtx();
  actor.turn += 1;
  const ev: LogEvent = {
    tick: s.tick, actorId: actor.id, habitIndex: null, habitsChecked: [], action: '', targetIds: [],
    results: ctx.results, signalsEmitted: ctx.signals, notes: ctx.notes, stateHash: '',
  };
  const finish = (spent: number) => {
    actor.charge -= spent;
    actor.charge += ctx.chargeRefund;
    actor.heard = [];
    checkWinner(s);
    ev.stateHash = stateHash(s);
    log.push(ev);
  };

  const stunned = upkeep(s, ctx, actor);
  if (!actor.alive) {
    ev.action = '(fainted)';
    return finish(0);
  }
  if (actor.mechanics.length && onTurnStart(s, ctx, actor)) ev.bossMechanic = true;
  if (stunned) {
    ev.action = '(stunned)';
    if (actor.charging) ctx.notes.push('Stun does not break Charging');
    ctx.notes.push('Stunned: skips its action');
    return finish(CHARGE_TO_ACT);
  }

  if (actor.charging) {
    actor.charging.turnsLeft -= 1;
    ev.habitIndex = actor.charging.habitIndex;
    if (actor.charging.turnsLeft > 0) {
      ev.action = '(charging)';
      ctx.notes.push(`charging ${moveDef(actor.charging.moveId)?.name} (${actor.charging.turnsLeft} left)`);
      return finish(CHARGE_TO_ACT);
    }
    const r = releaseCharge(s, ctx, actor);
    ev.action = r.action;
    ev.targetIds = r.targetIds;
    return finish(CHARGE_TO_ACT);
  }

  // Decide.
  let choice: Resolved | null = null;
  if (actor.temperament === 'stubborn' && chance(s, STUBBORN_CHANCE)) {
    choice = stubbornChoice(actor, s);
    if (choice) ctx.notes.push('Stubborn roll ignored habits');
  }
  if (!choice) {
    const d = evaluateHabits(actor, s);
    ev.habitsChecked = d.checked;
    ctx.notes.push(...d.notes);
    choice = { index: d.habitIndex ?? -1, action: d.action, target: d.target, targetIds: d.targetIds, habit: d.matches[0]?.habit };
    if (actor.temperament === 'curious' && d.matches.length > 1 && chance(s, CURIOUS_CHANCE)) {
      choice = d.matches[1];
      ctx.notes.push(`Curious roll: tried habit ${choice.index + 1} instead`);
    }
    // Echo mind: an emit habit doesn't end the turn; the next matching non-emit habit also fires.
    if (actor.mind === 'echo' && signalOf(choice.action)) {
      const follow = d.matches.find((m) => m.index > choice!.index && !signalOf(m.action));
      if (follow) {
        emitSignal(s, ctx, actor, signalOf(choice.action)!);
        ctx.notes.push(`Echo: emitted ${signalOf(choice.action)} and acted`);
        choice = follow;
      }
    }
  }
  ev.habitIndex = choice.index >= 0 ? choice.index : null;
  ev.action = choice.action;
  if (choice.index >= 0 && choice.habit) s.lastFired[actor.side] = { habit: { ...choice.habit }, actorId: actor.id };

  // Spellpower: abilities are paid for up front; the auto-attack is free.
  ctx.auto = choice.action === actor.auto;
  if (ctx.auto) actor.autos += 1;
  const paid = spend(actor, choice.action);
  if (paid) ctx.notes.push(paid);
  if (actor.passive?.type === 'ability_charge_refund' && isAbility(actor, choice.action)) {
    ctx.chargeRefund += actor.passive.amount;
    ctx.notes.push(`Tailwind +${actor.passive.amount} charge`);
  }

  // Act.
  const move = isShared(choice.action) ? undefined : moveDef(choice.action);
  if (move && move.chargeTurns) {
    ev.targetIds = startCharging(s, ctx, actor, move, choice.target, choice.targetIds, ev.habitIndex);
    if (!actor.charging) ev.targetIds = ev.targetIds.length ? ev.targetIds : choice.targetIds;
  } else {
    ev.targetIds = performAction(s, ctx, actor, choice.action, choice.target, choice.targetIds);
  }
  autoSpPassive(s, ctx, actor);
  finish(CHARGE_TO_ACT);
}

export function runBattle(
  player: CreatureInstance[],
  enemy: CreatureInstance[],
  seed: number,
  opts: BattleOpts = {},
): BattleResult {
  const maxTicks = opts.maxTicks ?? MAX_TICKS;
  const every = opts.snapshotEvery ?? 25;
  const s = opts.startFrom ? restore(opts.startFrom, [...player, ...enemy]) : createState(player, enemy, seed, opts.rules);
  const log: LogEvent[] = [];
  const snapshots: BattleSnapshot[] = [];
  const frames: Frame[] | undefined = opts.frames ? [captureFrame(s)] : undefined;

  while (!s.winner && s.tick < maxTicks) {
    if (s.tick % every === 0) snapshots.push(snapshot(s));
    s.tick += 1;
    const ready: CombatantState[] = [];
    for (const c of s.combatants) {
      if (!c.alive) continue;
      c.charge += effectiveSpd(s, c);
      if (c.charge >= CHARGE_TO_ACT) ready.push(c);
    }
    ready.sort(
      (a, b) =>
        effectiveSpd(s, b) - effectiveSpd(s, a) ||
        a.cell.row - b.cell.row ||
        a.cell.col - b.cell.col ||
        (a.side === b.side ? 0 : a.side === 'player' ? -1 : 1) ||
        a.index - b.index,
    );
    for (const c of ready) {
      if (s.winner) break;
      if (!c.alive || c.charge < CHARGE_TO_ACT) continue;
      act(s, c, log);
      if (frames) frames.push(captureFrame(s));
    }
  }
  const timedOut = !s.winner;
  if (!s.winner) s.winner = 'enemy'; // a timeout counts as a loss for the player
  return { winner: s.winner, ticks: s.tick, log, snapshots, finalState: s, timedOut, frames };
}

export { stateHash };
