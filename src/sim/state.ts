// Battle state: plain JSON-safe data so it can be snapshotted, hashed and restored.

import { EVOLUTIONS, EVOLVE_STAT_MULT } from '../data/evolutions';
import { BOND_NUMBERS, BOND_SIZE } from '../data/families';
import { GROWTH_PER_LEVEL } from '../data/elements';
import { blueprint } from '../data/registry';
import type {
  BattleRules, BossMechanic, Cell, CreatureInstance, ElementId, FamilyId, Habit, LegendaryId, MindId, PassiveEffect, RoleId, RuneId,
  SignalId, SpeciesDef, StatusId, SubRoleId, TargetId, Temperament,
} from '../data/types';
import { SPELLPOWER, autoMoveOf, baseSpellCap, knownMoves } from '../data/spellpower';
import { applyBattleStart } from './passives';
import { hashString } from './rng';

export type Side = 'player' | 'enemy';

export type StatusInstance = {
  id: StatusId;
  /** Remaining turns of the affected creature; null = until removed. */
  turns: number | null;
  stacks: number;
  /** Shield amount, etc. */
  value: number;
  sourceId?: string;
};

export type ChargingState = { moveId: string; turnsLeft: number; target: TargetId; targetIds: string[]; habitIndex: number | null };

export type CombatantState = {
  id: string;
  side: Side;
  index: number;
  speciesId: string;
  name: string;
  level: number;
  role: RoleId;
  subRole: SubRoleId;
  family: FamilyId;
  element: ElementId;
  temperament: Temperament;
  mind?: MindId;
  isBoss: boolean;
  mechanics: BossMechanic[];
  size: { rows: number; cols: number };
  cell: Cell;
  moves: string[];
  habits: Habit[];
  /** Number of pinned Instinct habits at the top of `habits`. */
  instinctCount: number;
  maxHp: number;
  hp: number;
  atk: number;
  mag: number;
  def: number;
  spd: number;
  charge: number;
  alive: boolean;
  turn: number;
  statuses: StatusInstance[];
  charging: ChargingState | null;
  /** Set on a creature that has been taunted: who it must attack. */
  tauntedBy: string | null;
  lastAttackerId: string | null;
  heard: { signal: SignalId; senderId: string }[];
  /** Has used its revive_once mechanic. */
  revived: boolean;
  /** ATK and MAG scaling it was made with; creatures it spawns get the same. */
  powerPct?: number;
  /** The free auto-attack. */
  auto: string;
  /** Spellpower now and its cap; spMax −1 = unlimited (enemies and bosses). */
  sp: number;
  spMax: number;
  /** Its species passive, if any. */
  passive?: PassiveEffect;
  /** Equipped gear's combat effects (M9); stats are already folded in. */
  gear?: { auto: number; runes: Record<string, RuneId>; legendaries: LegendaryId[] };
  /** Per-fight counters for passives. */
  autos: number;
  hitsTaken: number;
  passiveUses: number;
};

export type BattleState = {
  tick: number;
  rng: number;
  combatants: CombatantState[];
  cols: Record<Side, number>;
  bonds: Record<Side, FamilyId[]>;
  lastFired: Record<Side, { habit: Habit; actorId: string } | null>;
  reviveUsed: Record<Side, boolean>;
  fainted: Record<Side, number>;
  winner: Side | null;
  rules: BattleRules;
  /** Counter for ids of spawned creatures. */
  spawned: number;
};

export type BattleSnapshot = { tick: number; state: BattleState };

export function grow(base: number, level: number): number {
  return Math.floor(base * (1 + GROWTH_PER_LEVEL * (level - 1)));
}

/** The species as this instance has it: evolution changes the name, stats and one trait. */
export function speciesOf(inst: Pick<CreatureInstance, 'speciesId' | 'evolved'>): SpeciesDef {
  const sp = blueprint(inst.speciesId);
  const evo = inst.evolved ? EVOLUTIONS[inst.speciesId] : undefined;
  if (!evo) return sp;
  const st = sp.stats;
  const m = (n: number) => Math.floor(n * EVOLVE_STAT_MULT);
  return {
    ...sp,
    name: evo.name,
    stats: { hp: m(st.hp), atk: m(st.atk), mag: m(st.mag), def: m(st.def), spd: m(st.spd) },
    slotCap: sp.slotCap + (evo.change.type === 'slot' ? 1 : 0),
    instinct: evo.change.type === 'instinct' ? evo.change.instinct : sp.instinct,
    mind: evo.change.type === 'mind' ? evo.change.mind : sp.mind,
  };
}

/** Slot cap after extraction losses (never below 2). */
export function slotCapOf(inst: Pick<CreatureInstance, 'speciesId' | 'evolved' | 'slotsLost'>): number {
  return Math.max(2, speciesOf(inst).slotCap - (inst.slotsLost ?? 0));
}

/** Habit slots for an instance: min(slot cap, 2 + bond); a missing bond means the full cap. */
export function slotsFor(inst: CreatureInstance): number {
  const sp = blueprint(inst.speciesId);
  if (sp.isBoss) return Infinity;
  const cap = slotCapOf(inst);
  return inst.bond === undefined ? cap : Math.min(cap, 2 + inst.bond);
}

/** Effective habit list: the Instinct pinned on top, then the creature's own habits, cut to its slots. */
export function buildHabits(inst: CreatureInstance): { habits: Habit[]; instinctCount: number } {
  const sp = speciesOf(inst);
  const pinned = sp.instinct ? [sp.instinct] : [];
  const slots = slotsFor(inst);
  const own = inst.habits.slice(0, Math.max(0, slots - pinned.length));
  return { habits: [...pinned, ...own].map((h) => ({ ...h })), instinctCount: pinned.length };
}

/** Spell capacity for an instance: species base + levels + Attunement. Bosses and enemies: unlimited. */
export function spellCapOf(inst: Pick<CreatureInstance, 'speciesId' | 'evolved' | 'level' | 'attune' | 'gear'>): number {
  const sp = blueprint(inst.speciesId);
  if (sp.isBoss || sp.role === 'boss') return SPELLPOWER.unlimited;
  return baseSpellCap(sp, inst.level) + Math.min(SPELLPOWER.attuneMax, inst.attune ?? 0) + (inst.gear?.stats.sc ?? 0);
}

/** Level-scaled stats plus flat gear bonuses (before temperament, bonds and difficulty scaling). */
export function baseStatsOf(inst: Pick<CreatureInstance, 'speciesId' | 'evolved' | 'level' | 'gear'>): { hp: number; atk: number; mag: number; def: number; spd: number } {
  const st = speciesOf(inst).stats;
  const g = inst.gear?.stats ?? {};
  return {
    hp: grow(st.hp, inst.level) + (g.hp ?? 0),
    atk: grow(st.atk, inst.level) + (g.atk ?? 0),
    mag: grow(st.mag, inst.level) + (g.mag ?? 0),
    def: grow(st.def, inst.level) + (g.def ?? 0),
    spd: grow(st.spd, inst.level) + (g.spd ?? 0),
  };
}

function familyBonds(instances: CreatureInstance[]): FamilyId[] {
  const counts = new Map<FamilyId, number>();
  for (const i of instances) {
    const f = blueprint(i.speciesId).family;
    if (f === 'boss') continue;
    counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  const out: FamilyId[] = [];
  for (const [f, n] of counts) if (n >= BOND_SIZE) out.push(f);
  return out.sort();
}

export function makeCombatant(inst: CreatureInstance, side: Side, index: number, bonds: FamilyId[]): CombatantState {
  const sp = speciesOf(inst);
  const base = baseStatsOf(inst);
  let atk = base.atk;
  let mag = base.mag;
  let def = base.def;
  let spd = base.spd;
  if (sp.temperament === 'stubborn') {
    atk = Math.floor(atk * 1.1);
    mag = Math.floor(mag * 1.1);
  }
  if (inst.powerPct !== undefined) {
    atk = Math.floor((atk * inst.powerPct) / 100);
    mag = Math.floor((mag * inst.powerPct) / 100);
  }
  if (sp.temperament === 'curious') spd = Math.floor(spd * 1.1);
  if (bonds.includes('golemforged')) def = Math.floor(def * (1 + BOND_NUMBERS.golemforgedDef));
  const maxHp = Math.max(1, Math.floor((base.hp * (inst.hpPct ?? 100)) / 100));
  const { habits, instinctCount } = buildHabits(inst);
  // The enemy side never runs out: its scripts are the threat, not its resources.
  const spMax = side === 'enemy' ? SPELLPOWER.unlimited : spellCapOf(inst);
  return {
    id: inst.uid,
    side,
    index,
    speciesId: sp.id,
    name: inst.name ?? sp.name,
    level: inst.level,
    role: sp.role,
    subRole: sp.subRole,
    family: sp.family,
    element: sp.element,
    temperament: sp.temperament,
    mind: sp.mind,
    isBoss: !!sp.isBoss,
    mechanics: [...(sp.mechanics ?? []), ...(inst.extraMechanics ?? [])].map((m) => ({ ...m })) as BossMechanic[],
    ...(inst.powerPct !== undefined ? { powerPct: inst.powerPct } : {}),
    size: sp.size ? { ...sp.size } : { rows: 1, cols: 1 },
    cell: { ...inst.cell },
    moves: knownMoves(sp),
    auto: autoMoveOf(sp),
    spMax,
    sp: spMax < 0 ? spMax : Math.max(0, Math.min(spMax, inst.sp ?? spMax)),
    ...(sp.passive ? { passive: { ...sp.passive.effect } } : {}),
    ...(inst.gear ? { gear: { auto: inst.gear.stats.auto ?? 0, runes: { ...inst.gear.runes }, legendaries: [...inst.gear.legendaries] } } : {}),
    autos: 0,
    hitsTaken: 0,
    passiveUses: 0,
    habits,
    instinctCount,
    maxHp,
    hp: inst.hp === undefined ? maxHp : Math.max(1, Math.min(maxHp, inst.hp)),
    atk,
    mag,
    def,
    spd,
    charge: 0,
    alive: true,
    turn: 0,
    statuses: [],
    charging: null,
    tauntedBy: null,
    lastAttackerId: null,
    heard: [],
    revived: false,
  };
}

function gridCols(instances: CreatureInstance[]): number {
  for (const i of instances) {
    const sp = blueprint(i.speciesId);
    const right = i.cell.col + (sp.size?.cols ?? 1) - 1;
    if (right >= 3) return 4;
  }
  return 3;
}

export function createState(player: CreatureInstance[], enemy: CreatureInstance[], seed: number, rules: BattleRules = {}): BattleState {
  const seen = new Set<string>();
  for (const i of [...player, ...enemy]) {
    if (seen.has(i.uid)) throw new Error(`Duplicate creature uid: ${i.uid}`);
    seen.add(i.uid);
  }
  const bonds = { player: familyBonds(player), enemy: familyBonds(enemy) };
  const combatants = [
    ...player.map((p, i) => makeCombatant(p, 'player', i, bonds.player)),
    ...enemy.map((e, i) => makeCombatant(e, 'enemy', player.length + i, bonds.enemy)),
  ];
  if (rules.enemyShield) {
    for (const c of combatants) {
      if (c.side === 'enemy') c.statuses.push({ id: 'shielded', turns: null, stacks: 1, value: rules.enemyShield });
    }
  }
  const state: BattleState = {
    tick: 0,
    rng: seed | 0,
    combatants,
    cols: { player: gridCols(player), enemy: gridCols(enemy) },
    bonds,
    lastFired: { player: null, enemy: null },
    reviveUsed: { player: false, enemy: false },
    fainted: { player: 0, enemy: 0 },
    winner: null,
    rules: { ...rules },
    spawned: 0,
  };
  applyBattleStart(state);
  return state;
}

export function cloneState(s: BattleState): BattleState {
  return JSON.parse(JSON.stringify(s)) as BattleState;
}

export function snapshot(s: BattleState): BattleSnapshot {
  return { tick: s.tick, state: cloneState(s) };
}

/** Restore a snapshot, optionally replacing habits (for "edit habits and re-sim"). */
export function restore(snap: BattleSnapshot, habitsFrom?: CreatureInstance[]): BattleState {
  const s = cloneState(snap.state);
  if (habitsFrom) {
    for (const inst of habitsFrom) {
      const c = s.combatants.find((x) => x.id === inst.uid);
      if (!c) continue;
      const { habits, instinctCount } = buildHabits(inst);
      c.habits = habits;
      c.instinctCount = instinctCount;
    }
  }
  return s;
}

export function stateHash(s: BattleState): string {
  let str = `${s.tick}|${s.rng}|${s.winner ?? '-'}`;
  for (const c of s.combatants) {
    str += `|${c.id}:${c.hp}:${c.sp}:${c.charge}:${c.cell.row},${c.cell.col}:${c.alive ? 1 : 0}:${c.tauntedBy ?? ''}:`;
    for (const st of c.statuses) str += `${st.id}.${st.turns}.${st.stacks}.${st.value};`;
    if (c.charging) str += `C${c.charging.moveId}.${c.charging.turnsLeft}`;
    if (c.revived) str += 'R';
  }
  return hashString(str);
}

// ---- small helpers shared by the sim ----

export function living(s: BattleState, side: Side): CombatantState[] {
  return s.combatants.filter((c) => c.alive && c.side === side);
}

export function other(side: Side): Side {
  return side === 'player' ? 'enemy' : 'player';
}

export function byId(s: BattleState, id: string): CombatantState | undefined {
  return s.combatants.find((c) => c.id === id);
}

export function getStatus(c: CombatantState, id: StatusId): StatusInstance | undefined {
  return c.statuses.find((st) => st.id === id);
}

export function hasStatus(c: CombatantState, id: StatusId): boolean {
  return c.statuses.some((st) => st.id === id);
}

export function removeStatus(c: CombatantState, id: StatusId): void {
  c.statuses = c.statuses.filter((st) => st.id !== id);
}

export function hpPct(c: CombatantState): number {
  return (c.hp / c.maxHp) * 100;
}
