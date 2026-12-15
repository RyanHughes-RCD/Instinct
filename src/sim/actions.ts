// Performing actions: moves, damage, heals, statuses, Taunt, Interrupt, Cleanse, Swap, Signals.

import { AREA_MULT, HEAL_DIVISOR, ROW_MULT, TYPE_MULT, VARIANCE, ELEMENT_BEATS } from '../data/elements';
import { BOND_NUMBERS } from '../data/families';
import { moveDef } from '../data/moves';
import { PASSIVES } from '../data/roles';
import { STATUS_NUMBERS, statusDef } from '../data/statuses';
import type { ActionId, MoveDef, SignalId, StatusId, TargetId } from '../data/types';
import { onHit } from './bossMechanics';
import { byNearestColumn, expandShape, frontRow, isAdjacent, isCellFree, ROWS } from './grid';
import { isNegative, isShared, selectTarget, signalOf } from './habits';
import { SPELLPOWER } from '../data/spellpower';
import { LEGENDARY_NUMBERS, RUNE_NUMBERS } from '../data/gear';
import { attackerPassiveMult, giveSp, hasLegendary, targetPassiveMult } from './passives';
import { chance, nextRange } from './rng';
import {
  byId, getStatus, hasStatus, hpPct, living, other, removeStatus,
  type BattleState, type CombatantState,
} from './state';

export type TargetResult = { targetId: string; hpDelta: number; statusesAdded: string[] };

/** Mutable record of what happened during one creature's turn. */
export type TurnCtx = {
  results: TargetResult[];
  notes: string[];
  signals: SignalId[];
  /** Extra charge returned to the actor (Wait, Signal refunds). */
  chargeRefund: number;
  /** This turn's action is the actor's auto-attack (for auto-attack passives). */
  auto: boolean;
};

export function newCtx(): TurnCtx {
  return { results: [], notes: [], signals: [], chargeRefund: 0, auto: false };
}

function result(ctx: TurnCtx, id: string): TargetResult {
  let r = ctx.results.find((x) => x.targetId === id);
  if (!r) {
    r = { targetId: id, hpDelta: 0, statusesAdded: [] };
    ctx.results.push(r);
  }
  return r;
}

// ---------------------------------------------------------------- statuses

export function applyStatus(
  s: BattleState, ctx: TurnCtx, source: CombatantState | null, target: CombatantState,
  id: StatusId, opts: { turns?: number; value?: number; stacks?: number } = {},
): void {
  if (!target.alive) return;
  if (target.passive?.type === 'status_immune' && target.passive.status === id) {
    ctx.notes.push(`${target.name} is immune to ${id}`);
    return;
  }
  const def = statusDef(id);
  let turns: number | null = opts.turns ?? def.turns ?? null;
  if (turns !== null && source) {
    if (source.subRole === 'hexer' && def.negative) turns += PASSIVES.hexerExtraTurns;
    const bonds = s.bonds[source.side];
    if (bonds.includes('mycelial') && (id === 'poisoned' || id === 'rooted')) turns += BOND_NUMBERS.mycelialExtraTurns;
    if (bonds.includes('deepborn') && (id === 'silenced' || id === 'stunned')) turns += BOND_NUMBERS.deepbornExtraTurns;
  }
  const existing = getStatus(target, id);
  if (existing) {
    if (id === 'poisoned') existing.stacks = Math.min(STATUS_NUMBERS.poisonMaxStacks, existing.stacks + 1);
    else if (id === 'sunder') existing.stacks += opts.stacks ?? 1;
    if (existing.turns !== null && turns !== null) existing.turns = Math.max(existing.turns, turns);
    if (opts.value !== undefined) existing.value = Math.max(existing.value, opts.value);
    if (source) existing.sourceId = source.id;
  } else {
    target.statuses.push({ id, turns, stacks: opts.stacks ?? 1, value: opts.value ?? 0, sourceId: source?.id });
  }
  result(ctx, target.id).statusesAdded.push(id);
}

function giveShield(s: BattleState, ctx: TurnCtx, source: CombatantState, target: CombatantState, amount: number): void {
  if (source.passive?.type === 'shield_bonus') amount = Math.floor(amount * (1 + source.passive.pct / 100));
  applyStatus(s, ctx, source, target, 'shielded', { value: amount });
}

// ---------------------------------------------------------------- HP changes

export function faint(s: BattleState, ctx: TurnCtx, c: CombatantState, cause: string, element?: string): void {
  c.hp = 0;
  const undying = c.mechanics.find((m) => m.type === 'revive_once');
  if (undying && undying.type === 'revive_once' && !c.revived) {
    if (element === 'radiant') {
      ctx.notes.push(`${c.name} was finished with Radiant and can't revive`);
    } else {
      c.revived = true;
      c.hp = Math.max(1, Math.floor((c.maxHp * undying.percent) / 100));
      c.charging = null;
      c.statuses = [];
      ctx.notes.push(`${c.name} fainted (${cause}) and rose again`);
      return;
    }
  }
  const bonds = s.bonds[c.side];
  if (bonds.includes('bonebound') && !s.reviveUsed[c.side]) {
    s.reviveUsed[c.side] = true;
    c.hp = Math.max(1, Math.floor(c.maxHp * BOND_NUMBERS.boneboundReviveHp));
    c.statuses = [];
    c.charging = null;
    ctx.notes.push(`${c.name} fainted (${cause}) and revived (Bonebound bond)`);
    return;
  }
  c.alive = false;
  c.charging = null;
  c.statuses = [];
  c.charge = 0;
  s.fainted[c.side] += 1;
  // Anyone this creature had taunted is released.
  for (const x of s.combatants) if (x.tauntedBy === c.id) x.tauntedBy = null;
  ctx.notes.push(`${c.name} fainted (${cause})`);
  // Loyal Bones: allies with an ally_faint passive answer the loss.
  for (const a of living(s, c.side)) {
    if (a.passive?.type !== 'ally_faint') continue;
    const got = giveSp(a, a.passive.sp);
    a.charge += a.passive.charge;
    ctx.notes.push(`${a.name}: ${got ? `+${got} SP, ` : ''}+${a.passive.charge} charge (ally fainted)`);
  }
}

/** Apply damage after all multipliers: shields absorb first. Returns HP actually lost. */
export function takeDamage(s: BattleState, ctx: TurnCtx, target: CombatantState, amount: number, cause: string, element?: string): number {
  if (!target.alive || amount <= 0) return 0;
  let left = amount;
  const sh = getStatus(target, 'shielded');
  if (sh) {
    const absorbed = Math.min(sh.value, left);
    sh.value -= absorbed;
    left -= absorbed;
    if (sh.value <= 0) removeStatus(target, 'shielded');
    if (absorbed > 0) ctx.notes.push(`${target.name}'s shield absorbed ${absorbed}`);
  }
  const lost = Math.min(target.hp, left);
  target.hp -= lost;
  result(ctx, target.id).hpDelta -= lost;
  if (target.hp <= 0) faint(s, ctx, target, cause, element);
  else if (lost > 0) guardianHeal(s, ctx, target);
  return lost;
}

/** Second Wind: once per fight, an ally with guardian_heal heals a creature that drops below the line. */
function guardianHeal(s: BattleState, ctx: TurnCtx, target: CombatantState): void {
  for (const g of living(s, target.side)) {
    const p = g.passive;
    if (p?.type !== 'guardian_heal' || g.passiveUses > 0) continue;
    if ((target.hp / target.maxHp) * 100 >= p.belowPct) return;
    g.passiveUses += 1;
    const got = heal(s, ctx, target, Math.floor((p.power * g.mag) / HEAL_DIVISOR));
    ctx.notes.push(`${g.name}'s Second Wind heals ${target.name} +${got}`);
    return;
  }
}

export function heal(s: BattleState, ctx: TurnCtx, target: CombatantState, amount: number): number {
  if (!target.alive || amount <= 0) return 0;
  if (hasLegendary(target, 'mossweave_mantle')) amount = Math.floor(amount * (1 + LEGENDARY_NUMBERS.mossweaveHealPct / 100));
  const cap = target.side === 'player' && s.rules.healCapPct ? Math.floor((target.maxHp * s.rules.healCapPct) / 100) : target.maxHp;
  const gained = Math.max(0, Math.min(amount, cap - target.hp));
  target.hp += gained;
  result(ctx, target.id).hpDelta += gained;
  return gained;
}

// ---------------------------------------------------------------- damage formula

function typeMult(s: BattleState, attacker: CombatantState, move: MoveDef, target: CombatantState): number {
  let m = 1;
  const strong = s.bonds[attacker.side].includes('elemental') ? BOND_NUMBERS.elementalSuperEffective : TYPE_MULT.superEffective;
  if (ELEMENT_BEATS[move.element] === target.element) m *= strong;
  else if (ELEMENT_BEATS[target.element] === move.element) m *= TYPE_MULT.resisted;
  if (target.element === 'stone' && move.kind === 'physical') m *= TYPE_MULT.stoneVsPhysical;
  if (target.element === 'bone') {
    if (move.element === 'radiant') m *= TYPE_MULT.boneVsRadiant;
    else if (move.kind === 'elemental') m *= TYPE_MULT.boneVsElemental;
  }
  return m;
}

const FRENZY_THRESHOLD = 0.3;
const FRENZY_BONUS = 0.5;

export function attackStat(c: CombatantState, kind: MoveDef['kind']): number {
  const base = kind === 'physical' ? c.atk : c.mag;
  return hasStatus(c, 'rallied') ? base * (1 + STATUS_NUMBERS.ralliedAtk) : base;
}

export function computeDamage(
  s: BattleState, attacker: CombatantState, move: MoveDef, target: CombatantState, area: boolean, charged: boolean, isAuto = false,
): number {
  const a = attackStat(attacker, move.kind);
  const row = frontRow(target);
  let dmg = move.power * (a / (a + target.def));
  dmg *= typeMult(s, attacker, move, target);
  dmg *= ROW_MULT[Math.min(row, ROW_MULT.length - 1)];
  dmg *= nextRange(s, VARIANCE[0], VARIANCE[1]);
  if (area) dmg *= AREA_MULT;
  if (isAuto && attacker.spMax >= 0) dmg *= SPELLPOWER.autoMult;
  if (isAuto && attacker.gear?.auto) dmg *= 1 + attacker.gear.auto / 100;
  if (attacker.lastAttackerId === target.id && hasLegendary(attacker, 'grudgebite')) dmg *= 1 + LEGENDARY_NUMBERS.grudgePct / 100;
  // Attacker side bonuses
  if (attacker.subRole === 'striker' && target.hp / target.maxHp < PASSIVES.strikerExecuteThreshold) dmg *= 1 + PASSIVES.strikerExecuteBonus;
  if (row === ROWS - 1) {
    if (attacker.subRole === 'skirmisher') dmg *= 1 + PASSIVES.skirmisherBackRowBonus;
    if (s.bonds[attacker.side].includes('chitin')) dmg *= 1 + BOND_NUMBERS.chitinBackRowBonus;
  }
  if (charged && s.bonds[attacker.side].includes('wyrmkin')) dmg *= 1 + BOND_NUMBERS.wyrmkinChargedBonus;
  if (s.rules.frenzied && attacker.side === 'enemy' && attacker.hp / attacker.maxHp < FRENZY_THRESHOLD) dmg *= 1 + FRENZY_BONUS;
  dmg *= attackerPassiveMult(attacker, target, isAuto);
  // Target side modifiers
  dmg *= targetTakenMult(target);
  return Math.max(1, Math.floor(dmg));
}

function targetTakenMult(target: CombatantState): number {
  let m = 1;
  if (hasStatus(target, 'guarding')) m *= STATUS_NUMBERS.guardingTaken;
  if (target.subRole === 'bulwark' && frontRow(target) === 0) m *= 1 - PASSIVES.bulwarkFrontReduction;
  const sunder = getStatus(target, 'sunder');
  if (sunder) m *= 1 + STATUS_NUMBERS.sunderPerStack * sunder.stacks;
  if (hasStatus(target, 'exposed')) m *= 1 + STATUS_NUMBERS.exposedTaken;
  return m * targetPassiveMult(target);
}

// ---------------------------------------------------------------- moves

/** Resolve the list of creatures a move hits, applying Taunt redirects for single-target attacks. */
function resolveHits(s: BattleState, ctx: TurnCtx, actor: CombatantState, move: MoveDef, targetIds: string[]): CombatantState[] {
  const pool = living(s, move.side === 'enemy' ? other(actor.side) : actor.side);
  let cands = targetIds.map((id) => byId(s, id)!).filter((c) => c && c.alive);
  if (!cands.length) return [];
  let primary = cands.length === 1 ? cands[0] : byNearestColumn(actor, cands)[0];
  if (move.side === 'enemy' && move.shape === 'single' && actor.tauntedBy) {
    const t = byId(s, actor.tauntedBy);
    if (t && t.alive && hasStatus(t, 'taunting')) {
      if (t !== primary) ctx.notes.push(`redirected by Taunt → ${t.name}`);
      primary = t;
    } else actor.tauntedBy = null;
  }
  if (move.shape === 'single' && cands.length > 1 && move.side === 'ally') cands = [primary];
  return expandShape(primary, move.shape, pool);
}

/** A move at a fraction of its power (Echo rune). */
function scaledMove(move: MoveDef, f: number): MoveDef {
  return {
    ...move,
    power: Math.floor(move.power * f),
    effects: move.effects.map((e) =>
      e.type === 'heal' ? { ...e, power: Math.floor(e.power * f) } : e.type === 'shield' ? { ...e, amount: Math.floor(e.amount * f) } : e),
  };
}

export function performMove(
  s: BattleState, ctx: TurnCtx, actor: CombatantState, move0: MoveDef, targetIds: string[], charged: boolean, echo = false,
): string[] {
  // Runes sit on abilities, never on the auto-attack (even when a habit aims it).
  const rune = move0.id !== actor.auto ? actor.gear?.runes[move0.id] : undefined;
  const move = rune === 'spread' && move0.shape === 'single' ? { ...move0, shape: 'splash' as const } : move0;
  if (rune === 'spread' && move !== move0 && !echo) ctx.notes.push('Spread rune: Splash');
  const hits = resolveHits(s, ctx, actor, move, targetIds);
  const area = move.shape !== 'single';
  let healed = 0;
  let dealt = 0;
  let killed = false;
  for (const t of hits) {
    if (!t.alive) continue;
    if (move.power > 0 && move.side === 'enemy') {
      const dmg = computeDamage(s, actor, move, t, area, charged, ctx.auto);
      t.lastAttackerId = actor.id;
      const lost = takeDamage(s, ctx, t, dmg, `${actor.name}'s ${move.name}`, move.element);
      dealt += dmg;
      if (!t.alive) killed = true;
      onPassiveHit(s, ctx, actor, t, lost);
      if (actor.subRole === 'brawler') heal(s, ctx, actor, Math.floor(dmg * PASSIVES.brawlerLifesteal));
      if (move.range === 'melee' && hasStatus(t, 'thorned') && actor.alive) {
        takeDamage(s, ctx, actor, Math.max(1, Math.floor(dmg * STATUS_NUMBERS.thornsReflect)), `${t.name}'s thorns`);
      }
      onHit(s, ctx, actor, t, lost);
    }
    for (const e of move.effects) {
      if (!t.alive && e.type !== 'heal') continue;
      switch (e.type) {
        case 'status':
          if (e.chance === undefined || chance(s, e.chance)) {
            let turns = e.turns;
            if (rune === 'linger') {
              const d = e.turns ?? statusDef(e.status).turns;
              if (d !== undefined) turns = d + 1;
            }
            applyStatus(s, ctx, actor, t, e.status, { turns, value: e.value });
          }
          break;
        case 'shield':
          giveShield(s, ctx, actor, t, e.amount);
          break;
        case 'heal': {
          const bonus = actor.passive?.type === 'heal_bonus' ? 1 + actor.passive.pct / 100 : 1;
          const want = Math.floor(((e.power * actor.mag) / HEAL_DIVISOR) * bonus);
          const got = heal(s, ctx, t, want);
          healed += got;
          // Overflow Lantern: what didn't fit becomes Shield.
          if (hasLegendary(actor, 'overflow_lantern') && t.alive && want > got) giveShield(s, ctx, actor, t, want - got);
          break;
        }
        case 'charge_gift':
          t.charge += e.amount;
          ctx.notes.push(`${t.name} +${e.amount} charge`);
          break;
        case 'interrupt':
          interrupt(ctx, t);
          break;
        case 'strip_buff':
          stripBuff(ctx, t);
          break;
        case 'pull_front':
          pullFront(s, ctx, t);
          break;
        case 'percent_max_hp': {
          // Difficulty power scaling applies to %-of-max-HP hits too (a Novice Cataclysm is gentler).
          let dmg = Math.floor((t.maxHp * e.percent * (actor.powerPct ?? 100)) / 10000);
          if (hasStatus(t, 'guarding')) dmg = Math.floor(dmg * STATUS_NUMBERS.guardingTaken);
          t.lastAttackerId = actor.id;
          takeDamage(s, ctx, t, dmg, `${actor.name}'s ${move.name}`, move.element);
          break;
        }
      }
    }
  }
  if (healed > 0 && actor.subRole === 'mender') {
    const self = heal(s, ctx, actor, Math.floor(healed * PASSIVES.menderSelfHeal));
    if (self > 0) ctx.notes.push(`Mender passive +${self}`);
  }
  const ids = hits.map((h) => h.id);
  // Fang of the Pack: auto-attacks also hit a Splash around the target at 40%.
  if (ctx.auto && !echo && move.shape === 'single' && move.side === 'enemy' && move.power > 0 && hits[0] && hasLegendary(actor, 'fang_of_the_pack')) {
    const pool = living(s, other(actor.side));
    for (const t of expandShape(hits[0], 'splash', pool)) {
      if (t === hits[0] || !t.alive) continue;
      const dmg = Math.max(1, Math.floor((computeDamage(s, actor, move, t, false, charged, true) * LEGENDARY_NUMBERS.fangSplashPct) / 100));
      t.lastAttackerId = actor.id;
      takeDamage(s, ctx, t, dmg, `${actor.name}'s Fang of the Pack`, move.element);
      dealt += dmg;
      if (!t.alive) killed = true;
      ids.push(t.id);
    }
  }
  if (killed && !echo && hasLegendary(actor, 'quickblade')) {
    ctx.chargeRefund += LEGENDARY_NUMBERS.quickbladeCharge;
    ctx.notes.push(`Quickblade +${LEGENDARY_NUMBERS.quickbladeCharge} charge`);
  }
  if (rune === 'siphon' && dealt > 0 && actor.alive) {
    const got = heal(s, ctx, actor, Math.floor((dealt * RUNE_NUMBERS.siphonPct) / 100));
    if (got > 0) ctx.notes.push(`Siphon rune +${got}`);
  }
  if (rune === 'haste' && !echo) {
    ctx.chargeRefund += RUNE_NUMBERS.hasteCharge;
    ctx.notes.push(`Haste rune +${RUNE_NUMBERS.hasteCharge} charge`);
  }
  if (rune === 'echo' && !echo && actor.alive && chance(s, RUNE_NUMBERS.echoChance)) {
    const again = targetIds.filter((id) => byId(s, id)?.alive);
    if (again.length) {
      ctx.notes.push(`Echo rune: ${move0.name} fires again at half power`);
      performMove(s, ctx, actor, scaledMove(move0, RUNE_NUMBERS.echoPower), again, charged, true);
    }
  }
  return ids;
}

/** Passives that trigger when an attack lands: Hoarder, Ink Reserve, auto-attack statuses, Moon Dust. */
function onPassiveHit(s: BattleState, ctx: TurnCtx, actor: CombatantState, t: CombatantState, lost: number): void {
  const p = actor.passive;
  if (p?.type === 'kill_sp' && !t.alive && giveSp(actor, p.sp)) ctx.notes.push(`${actor.name}: +${p.sp} SP (killing blow)`);
  const tp = t.passive;
  if (tp?.type === 'sp_when_hit' && t.alive) {
    t.hitsTaken += 1;
    if (t.hitsTaken % tp.every === 0 && giveSp(t, 1)) ctx.notes.push(`${t.name}: +1 SP (hit ${t.hitsTaken})`);
  }
  if (!ctx.auto || !p) return;
  if (p.type === 'auto_status' && t.alive && chance(s, p.chance)) applyStatus(s, ctx, actor, t, p.status);
  if (p.type === 'auto_lifeline' && lost > 0) {
    const allies = living(s, actor.side);
    const low = allies.reduce((a, b) => (hpPct(b) < hpPct(a) ? b : a), allies[0]);
    const got = low ? heal(s, ctx, low, Math.floor((lost * p.pct) / 100)) : 0;
    if (got > 0) ctx.notes.push(`Moon Dust heals ${low.name} +${got}`);
  }
}

function interrupt(ctx: TurnCtx, t: CombatantState): void {
  if (!t.charging) return;
  ctx.notes.push(`interrupted ${t.name}'s ${moveDef(t.charging.moveId)?.name ?? t.charging.moveId}`);
  t.charging = null;
  removeStatus(t, 'charging');
}

const BUFF_STRIP_ORDER: StatusId[] = ['shielded', 'rallied', 'thorned', 'guarding', 'taunting'];
function stripBuff(ctx: TurnCtx, t: CombatantState): void {
  for (const id of BUFF_STRIP_ORDER) {
    if (hasStatus(t, id)) {
      removeStatus(t, id);
      ctx.notes.push(`stripped ${id} from ${t.name}`);
      return;
    }
  }
}

function pullFront(s: BattleState, ctx: TurnCtx, t: CombatantState): void {
  if (t.size.rows * t.size.cols > 1 || t.cell.row === 0) return;
  const side = living(s, t.side).filter((x) => x !== t);
  const cols = s.cols[t.side];
  const order = [...Array(cols).keys()].sort((a, b) => Math.abs(a - t.cell.col) - Math.abs(b - t.cell.col) || a - b);
  for (const c of order) {
    if (isCellFree(0, c, side, cols)) {
      t.cell = { row: 0, col: c };
      ctx.notes.push(`${t.name} pulled to the Front row`);
      return;
    }
  }
}

// ---------------------------------------------------------------- shared actions and dispatch

export const SHIELD_ACTION_AMOUNT = 15;

/** Perform any action. Returns the ids actually affected. */
export function performAction(
  s: BattleState, ctx: TurnCtx, actor: CombatantState, action: ActionId, target: TargetId, targetIds: string[],
): string[] {
  if (!isShared(action)) {
    const move = moveDef(action);
    if (!move) {
      ctx.notes.push(`unknown move ${action}`);
      return [];
    }
    return performMove(s, ctx, actor, move, targetIds, false);
  }
  const targets = targetIds.map((id) => byId(s, id)!).filter((c) => c && c.alive);
  const sig = signalOf(action);
  if (sig) {
    emitSignal(s, ctx, actor, sig);
    return [actor.id];
  }
  switch (action) {
    case 'guard':
      applyStatus(s, ctx, actor, actor, 'guarding');
      if (hasLegendary(actor, 'stoneheart_plate')) {
        giveShield(s, ctx, actor, actor, Math.max(1, Math.floor((actor.maxHp * LEGENDARY_NUMBERS.stoneheartShieldPct) / 100)));
      }
      return [actor.id];
    case 'wait':
      ctx.chargeRefund += 50;
      return [actor.id];
    case 'taunt':
      taunt(s, ctx, actor, targets);
      return targets.map((t) => t.id);
    case 'shield': {
      const t = targets.length > 1 ? lowestOf(targets) : targets[0];
      if (t) giveShield(s, ctx, actor, t, SHIELD_ACTION_AMOUNT);
      return t ? [t.id] : [];
    }
    case 'interrupt': {
      const t = targets.find((x) => x.charging);
      if (t) interrupt(ctx, t);
      return t ? [t.id] : [];
    }
    case 'cleanse': {
      const t = targets.find((x) => x.statuses.some((st) => isNegative(st.id)));
      if (t) cleanse(ctx, t);
      return t ? [t.id] : [];
    }
    case 'swap':
      return swap(s, ctx, actor, target, targets);
  }
  return [];
}

function lowestOf(list: CombatantState[]): CombatantState {
  return list.reduce((a, b) => (hpPct(b) < hpPct(a) ? b : a));
}

function taunt(s: BattleState, ctx: TurnCtx, actor: CombatantState, targets: CombatantState[]): void {
  applyStatus(s, ctx, actor, actor, 'taunting');
  for (const t of targets) t.tauntedBy = actor.id;
  // The Taunt swap: Sunder falls off every other ally.
  for (const a of living(s, actor.side)) {
    if (a !== actor && hasStatus(a, 'sunder')) {
      removeStatus(a, 'sunder');
      ctx.notes.push(`Sunder cleared from ${a.name} (Taunt swap)`);
    }
  }
  if (actor.subRole === 'warden') {
    for (const a of living(s, actor.side)) if (a !== actor && isAdjacent(actor, a)) giveShield(s, ctx, actor, a, PASSIVES.wardenTauntShield);
  }
  if (hasLegendary(actor, 'tidecallers_shell') && giveSp(actor, LEGENDARY_NUMBERS.tidecallerSp)) {
    ctx.notes.push(`Tidecaller’s Shell +${LEGENDARY_NUMBERS.tidecallerSp} SP`);
  }
  ctx.notes.push(`${actor.name} taunts ${targets.map((t) => t.name).join(', ')}`);
}

function cleanse(ctx: TurnCtx, t: CombatantState): void {
  const neg = t.statuses.filter((st) => isNegative(st.id));
  neg.sort((a, b) => (statusDef(a.id).cleansePriority ?? 99) - (statusDef(b.id).cleansePriority ?? 99));
  const st = neg[0];
  if (!st) return;
  removeStatus(t, st.id);
  ctx.notes.push(`cleansed ${st.id} from ${t.name}`);
}

function swap(s: BattleState, ctx: TurnCtx, actor: CombatantState, target: TargetId, targets: CombatantState[]): string[] {
  if (actor.size.rows * actor.size.cols > 1) return [];
  const cols = s.cols[actor.side];
  const mates = living(s, actor.side).filter((x) => x !== actor);
  if (target === 'self') {
    // Step back a row if possible, else forward, else any free cell.
    const { row, col } = actor.cell;
    const tries: [number, number][] = [[row + 1, col], [row - 1, col]];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < cols; c++) tries.push([r, c]);
    for (const [r, c] of tries) {
      if (isCellFree(r, c, mates, cols)) {
        ctx.notes.push(`${actor.name} moved to row ${r} col ${c}`);
        actor.cell = { row: r, col: c };
        return [actor.id];
      }
    }
    return [];
  }
  const other_ = targets.find((t) => isAdjacent(actor, t) && t.size.rows * t.size.cols === 1);
  if (!other_) return [];
  const tmp = actor.cell;
  actor.cell = other_.cell;
  other_.cell = tmp;
  ctx.notes.push(`${actor.name} swapped places with ${other_.name}`);
  return [actor.id, other_.id];
}

export function emitSignal(s: BattleState, ctx: TurnCtx, actor: CombatantState, sig: SignalId): void {
  if (hasStatus(actor, 'silenced')) {
    ctx.notes.push('Silenced: Signal failed');
    return;
  }
  const choir = hasLegendary(actor, 'choirstone');
  for (const a of living(s, actor.side)) {
    if (a === actor) continue;
    a.heard.push({ signal: sig, senderId: actor.id });
    if (choir) a.charge += LEGENDARY_NUMBERS.choirCharge;
  }
  if (choir) ctx.notes.push(`Choirstone: listeners +${LEGENDARY_NUMBERS.choirCharge} charge`);
  ctx.signals.push(sig);
  let refund = 0;
  if (actor.subRole === 'tactician') refund += PASSIVES.tacticianSignalRefund;
  if (s.bonds[actor.side].includes('fae')) refund += BOND_NUMBERS.faeExtraRefund;
  ctx.chargeRefund += refund;
  const p = actor.passive;
  if (p?.type === 'signal_sp' && actor.passiveUses < p.perFight) {
    actor.passiveUses += 1;
    let n = 0;
    for (const a of living(s, actor.side)) if (a !== actor && giveSp(a, 1)) n++;
    if (n) ctx.notes.push(`Lantern Oil: +1 SP to ${n} all${n > 1 ? 'ies' : 'y'}`);
  }
}

/** Start or immediately use a move that needs Charging. */
export function startCharging(
  s: BattleState, ctx: TurnCtx, actor: CombatantState, move: MoveDef, target: TargetId, targetIds: string[], habitIndex: number | null,
): string[] {
  let turns = move.chargeTurns ?? 0;
  if (actor.subRole === 'caster') turns -= PASSIVES.casterChargeReduction;
  if (turns <= 0) return performMove(s, ctx, actor, move, targetIds, true);
  actor.charging = { moveId: move.id, turnsLeft: turns, target, targetIds, habitIndex };
  applyStatus(s, ctx, actor, actor, 'charging');
  ctx.notes.push(`${actor.name} begins charging ${move.name} (${turns} turn${turns > 1 ? 's' : ''})`);
  return [];
}

/** Release a charged move: keep the original targets if alive, otherwise re-select. */
export function releaseCharge(s: BattleState, ctx: TurnCtx, actor: CombatantState): { action: string; targetIds: string[] } {
  const ch = actor.charging!;
  actor.charging = null;
  removeStatus(actor, 'charging');
  const move = moveDef(ch.moveId)!;
  let ids = ch.targetIds.filter((id) => byId(s, id)?.alive);
  if (!ids.length) ids = selectTarget(actor, ch.target, null, s).map((c) => c.id);
  if (!ids.length) ids = selectTarget(actor, 'nearest_enemy', null, s).map((c) => c.id);
  if (!ids.length) {
    const e = living(s, other(actor.side));
    if (e.length) ids = [byNearestColumn(actor, e)[0].id];
  }
  ctx.notes.push(`${move.name} released`);
  return { action: move.id, targetIds: ids.length ? performMove(s, ctx, actor, move, ids, true) : [] };
}
