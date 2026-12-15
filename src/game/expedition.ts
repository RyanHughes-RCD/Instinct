// Expedition runs: deterministic encounter generation, resolution, rest stops,
// auto-repeat and offline catch-up. Pure functions of plain data; the caller
// passes `now`, so the same save gives the same result on any device.

import { rollEncounterLoot, type LootDrop } from './loot';
import {
  AFFIXES, CLIMB, DUO, EXPEDITION, difficulty, enemyType,
  type AffixDef, type DifficultyId, type EncounterEntry, type EnemyTypeId,
} from '../data/expeditions';
import { blueprint } from '../data/registry';
import { dungeonOf, instanceDef, roomType, type InstanceDef, type Room } from '../data/dungeons';
import type { BattleRules, Cell, CreatureInstance } from '../data/types';
import { runBattle, type BattleResult } from '../sim/battle';
import { isCellFree } from '../sim/grid';
import { hash, nextFloat, type RngState } from '../sim/rng';
import { grow, spellCapOf, speciesOf } from '../sim/state';
import { SPELLPOWER } from '../data/spellpower';
import { BOSS_XP_MULT, enemyXp } from '../data/progression';
import { rollEncounterEgg, type EggRoll } from './wild';
import type { ReplaySource } from './replay';
import { tutorialEnemies } from './onboarding';

export type EncounterKind = 'fight' | 'rest' | 'boss';

export type EncounterResult = {
  /** Global encounter index across auto-repeated runs. */
  index: number;
  run: number;
  /** 0–8 within the run. */
  slot: number;
  kind: EncounterKind;
  won: boolean;
  ticks: number;
  seeds: number;
  /** Creature XP the fight is worth (split across `party`); 0 for losses and rests. */
  xp: number;
  /** Creatures that fought (standing at the start). */
  party: string[];
  /** A wild egg found after a win. */
  egg?: EggRoll;
  /** Gear and runes found after a win (M9). */
  loot?: LootDrop;
  /** The boss a boss room held (raids have two). */
  bossId?: string;
  /** Level of the strongest enemy, for the XP level-gap rule. Missing on older saves. */
  enemyLevel?: number;
};

export type ExpeditionParams = {
  type: EnemyTypeId; difficulty: DifficultyId; duo: boolean; autoRepeat: boolean;
  /** Dungeon or raid id (data/dungeons.ts). Missing on older saves: the type's dungeon. */
  instance?: string;
};

export type ExpeditionState = ExpeditionParams & {
  bossId: string;
  seed: number;
  startedAt: number;
  partySnapshot: CreatureInstance[];
  encountersCleared: number;
  wipedOn?: number;
  /** Party HP going into the fight that wiped, so the wipe can be replayed. */
  wipeHp?: Record<string, number>;
  /** Party SP going into the fight that wiped. */
  wipeSp?: Record<string, number>;
  /** Progress cache: everything below can be rebuilt by replaying from the start. */
  resolved: number;
  hp: Record<string, number>;
  /** Spellpower carried between encounters (DESIGN.md "Auto-attacks, abilities and spellpower"). Missing = full (older saves). */
  sp?: Record<string, number>;
  seedsEarned: number;
  runsCompleted: number;
  completed: boolean;
  results: EncounterResult[];
  /** Mythic weekly affix, fixed when the run starts. */
  affixId: string | null;
  /** The onboarding run: its first fights are scripted (data/onboarding.ts). */
  tutorial?: boolean;
};

export type EncounterPlan = {
  index: number;
  run: number;
  slot: number;
  kind: EncounterKind;
  seed: number;
  enemies: CreatureInstance[];
  rules: BattleRules;
};

const RESULTS_KEPT = 60;

/** The dungeon or raid a run goes through. */
export function instanceOf(e: Pick<ExpeditionParams, 'type' | 'instance'>): InstanceDef {
  return e.instance ? instanceDef(e.instance) : dungeonOf(e.type)!;
}

/** Rooms in one pass of the run. */
export function roomsOf(e: Pick<ExpeditionParams, 'type' | 'instance'>): Room[] {
  return instanceOf(e).rooms;
}

type LapKey = Pick<ExpeditionParams, 'type' | 'instance' | 'autoRepeat'> & { seed: number };

/**
 * The rooms of lap `lap` (0-based). The first lap, and any run that doesn't
 * auto-repeat, is the dungeon as written. Later laps of a climb are a seeded
 * shuffle of the dungeon's fight rooms: bosses stay where they are, the
 * written rest stops become fights, and a rest stop turns up only now and then
 * (CLIMB.restChance) at a random room.
 */
export function lapRooms(e: LapKey, lap: number): Room[] {
  const rooms = roomsOf(e);
  if (lap <= 0 || !e.autoRepeat) return rooms;
  const r: RngState = { rng: hash(e.seed ^ 0x1a9c11b5, lap) | 0 };
  const out: Room[] = [];
  let segment: Room[] = [];
  const flush = (upTo: number) => {
    const fights = segment.filter((x) => x.kind === 'fight');
    if (!fights.length) fights.push(...segment);
    const deck = [...fights];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(nextFloat(r) * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    for (let i = 0; i < segment.length; i++) out.push(deck[i] ?? fights[Math.floor(nextFloat(r) * fights.length)]);
    segment = [];
    if (upTo < rooms.length) out.push(rooms[upTo]);
  };
  rooms.forEach((room, i) => (room.kind === 'boss' ? flush(i) : segment.push(room)));
  if (segment.length) flush(rooms.length);
  if (nextFloat(r) < CLIMB.restChance) {
    const open = out.map((x, i) => (x.kind === 'fight' && i > 0 ? i : -1)).filter((i) => i >= 0);
    const rests = rooms.filter((x) => x.kind === 'rest');
    if (open.length && rests.length) {
      const at = open[Math.floor(nextFloat(r) * open.length)];
      out[at] = rests[Math.floor(nextFloat(r) * rests.length)];
    }
  }
  return out;
}

/** The boss in a boss room. */
export function roomBoss(inst: InstanceDef, room: Room): string {
  return enemyType(roomType(inst, room)).bossId;
}

/** Bosses of a run, in order. */
export function bossesOf(inst: InstanceDef): string[] {
  return inst.rooms.filter((r) => r.kind === 'boss').map((r) => roomBoss(inst, r));
}

/**
 * Why a raid can't be run at a difficulty yet, or null. Each wing's boss must
 * first be cleared in its own dungeon at that difficulty.
 */
export function raidLock(inst: InstanceDef, diff: DifficultyId, bossClears: Record<string, string[]>): string | null {
  if (inst.kind !== 'raid') return null;
  if (inst.difficulties && !inst.difficulties.includes(diff)) return `Raids start at ${difficulty(inst.difficulties[0]).name}`;
  const missing = inst.types.filter((t) => !(bossClears[enemyType(t).bossId] ?? []).includes(diff));
  if (!missing.length) return null;
  return `Clear ${missing.map((t) => dungeonOf(t)!.name).join(' and ')} on ${difficulty(diff).name} first`;
}
export const MAX_OFFLINE_ENCOUNTERS = Math.floor(EXPEDITION.offlineCapMs / EXPEDITION.encounterMs);

export function partyCap(p: Pick<ExpeditionParams, 'difficulty' | 'duo'>): number {
  return p.duo ? DUO.partyCap : difficulty(p.difficulty).partyCap;
}

export function maxHpOf(inst: CreatureInstance): number {
  return grow(speciesOf(inst).stats.hp, inst.level);
}

/** The Mythic affix for the week containing `now`, if the difficulty has affixes. */
export function weeklyAffix(diff: DifficultyId, now: number): AffixDef | null {
  if (diff !== 'mythic') return null;
  const week = Math.floor(now / EXPEDITION.weekMs);
  return AFFIXES[hash(week, 0xaf) % AFFIXES.length];
}

export function affixOf(e: Pick<ExpeditionState, 'affixId'>): AffixDef | null {
  return AFFIXES.find((a) => a.id === e.affixId) ?? null;
}

/** Start a run. Returns an error message instead when the party doesn't fit. */
export function startExpedition(
  params: ExpeditionParams, party: CreatureInstance[], seed: number, now: number, tutorial = false,
): ExpeditionState | string {
  const t = enemyType(params.type);
  if (!params.instance && !dungeonOf(params.type)) return `${t.name} expeditions aren't available yet`;
  const inst = instanceOf(params);
  if (!inst.types.includes(params.type)) return 'That enemy type isn’t in this dungeon';
  if (!inst.types.every((x) => enemyType(x).mvp)) return `${inst.name} isn't open yet`;
  if (inst.difficulties && !inst.difficulties.includes(params.difficulty)) return `${inst.name} can't be run at ${difficulty(params.difficulty).name}`;
  if (!party.length) return 'Place at least one creature in your party';
  const cap = partyCap(params);
  if (party.length > cap) return `This expedition allows ${cap} creature${cap > 1 ? 's' : ''}; your party has ${party.length}`;
  const cols = difficulty(params.difficulty).gridCols;
  if (party.some((p) => p.cell.col >= cols)) return `This expedition uses a ${cols}-column grid`;
  const snap = party.map((p) => ({ ...p, hp: undefined, habits: p.habits.map((h) => ({ ...h })), cell: { ...p.cell } }));
  return {
    ...params,
    instance: inst.id,
    bossId: bossesOf(inst).at(-1) ?? t.bossId,
    seed: seed >>> 0,
    startedAt: now,
    partySnapshot: snap,
    encountersCleared: 0,
    resolved: 0,
    hp: fullHp(snap),
    sp: fullSp(snap),
    seedsEarned: 0,
    runsCompleted: 0,
    completed: false,
    results: [],
    affixId: weeklyAffix(params.difficulty, now)?.id ?? null,
    ...(tutorial ? { tutorial: true } : {}),
  };
}

export function fullSp(party: CreatureInstance[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of party) out[p.uid] = Math.max(0, spellCapOf(p));
  return out;
}

/** SP going into the next encounter (full for a run started before spellpower existed). */
export function spOf(e: Pick<ExpeditionState, 'sp' | 'partySnapshot'>, uid: string): number {
  const p = e.partySnapshot.find((x) => x.uid === uid);
  const cap = p ? Math.max(0, spellCapOf(p)) : 0;
  return Math.min(cap, e.sp?.[uid] ?? cap);
}

export function fullHp(party: CreatureInstance[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of party) out[p.uid] = maxHpOf(p);
  return out;
}

export function isOver(e: ExpeditionState): boolean {
  return e.wipedOn !== undefined || e.completed;
}

// ---------------------------------------------------------------- generation

function pickWeighted<T extends { weight: number }>(r: RngState, list: T[]): T {
  const total = list.reduce((a, x) => a + x.weight, 0);
  let roll = nextFloat(r) * total;
  for (const x of list) {
    roll -= x.weight;
    if (roll < 0) return x;
  }
  return list[list.length - 1];
}

function rangeInt(r: RngState, lo: number, hi: number): number {
  return lo + Math.floor(nextFloat(r) * (hi - lo + 1));
}

/** Free cells for an enemy, front-placed ones fill rows 0→2, back-placed ones 2→0; columns in a seeded order. */
function placeAll(r: RngState, species: { speciesId: string; place: 'front' | 'back' }[], cols: number, taken: CreatureInstance[]): Cell[] {
  const cells: Cell[] = [];
  const occupied = taken.map((t) => ({ cell: t.cell, size: blueprint(t.speciesId).size ?? { rows: 1, cols: 1 } }));
  for (const s of species) {
    const rows = s.place === 'front' ? [0, 1, 2] : [2, 1, 0];
    const colOrder = Array.from({ length: cols }, (_, i) => i);
    for (let i = colOrder.length - 1; i > 0; i--) {
      const j = Math.floor(nextFloat(r) * (i + 1));
      [colOrder[i], colOrder[j]] = [colOrder[j], colOrder[i]];
    }
    let cell: Cell | null = null;
    for (const row of rows) {
      for (const col of colOrder) {
        if (isCellFree(row, col, occupied, cols)) {
          cell = { row, col };
          break;
        }
      }
      if (cell) break;
    }
    if (!cell) break; // grid full
    occupied.push({ cell, size: { rows: 1, cols: 1 } });
    cells.push(cell);
  }
  return cells;
}

/** What encounter `index` (global, across repeats) is. Deterministic from the run seed. */
export function planEncounter(e: ExpeditionState, index: number): EncounterPlan {
  const inst = instanceOf(e);
  const len = inst.rooms.length;
  const run = Math.floor(index / len);
  const slot = index % len;
  const rooms = lapRooms(e, run);
  const room = rooms[slot];
  const kind: EncounterKind = room.kind;
  const seed = hash(e.seed, index);
  const affix = affixOf(e);
  const rules: BattleRules = { ...difficulty(e.difficulty).rules, ...affix?.rules };
  if (kind === 'rest') return { index, run, slot, kind, seed, enemies: [], rules };
  const scripted = e.tutorial ? tutorialEnemies(index) : null;
  if (scripted) return { index, run, slot, kind, seed, enemies: scripted, rules };

  const r: RngState = { rng: hash(e.seed ^ 0x5eed5eed, index) | 0 };
  const t = enemyType(roomType(inst, room));
  const d = difficulty(e.difficulty);
  // Each lap of a climb is tougher: higher levels, more power, now and then an extra enemy.
  const climb = e.autoRepeat ? run : 0;
  const duoLevel = (lvl: number) => Math.max(1, e.duo ? Math.floor(lvl * DUO.levelMult) : lvl);
  const scale = (lvl: number) => Math.max(duoLevel(lvl), Math.min(duoLevel(lvl) + climb * CLIMB.levelsPerLap, duoLevel(d.levels[1] + CLIMB.levelHeadroom)));
  const tough = Math.pow(1 + CLIMB.toughPctPerLap / 100, climb);
  const ramp = (pct: number) => Math.round(pct * tough);
  const enemies: CreatureInstance[] = [];
  let n = 0;
  const add = (speciesId: string, level: number, cell: Cell, extra?: CreatureInstance['extraMechanics'], hpPct?: number, powerPct?: number) => {
    const sp = blueprint(speciesId);
    enemies.push({
      uid: `e${index}-${n++}`, speciesId, level, cell,
      habits: (sp.aiHabits ?? []).map((h) => ({ ...h })),
      extraMechanics: extra,
      hpPct,
      ...(powerPct !== undefined && powerPct !== 100 ? { powerPct } : {}),
    });
  };

  let count: number;
  let level: number;
  if (kind === 'boss') {
    const boss = blueprint(t.bossId);
    add(t.bossId, scale(d.bossLevel), { ...t.bossCell }, d.heroicMechanics ? boss.heroicMechanics : undefined, ramp(d.bossHpPct * (t.bossHpMult ?? 1) * (e.duo ? DUO.bossHpMult : 1)), ramp(d.bossPowerPct * (e.duo ? DUO.bossPowerMult : 1)));
    level = scale(d.levels[1]); // adds come at the top of the band
    count = Math.max(0, d.bossAdds + (e.duo ? DUO.bossAddsDelta : 0));
  } else {
    // Levels climb from the bottom of the band to near the top across the run's fights.
    const fightNo = rooms.slice(0, slot).filter((x) => x.kind === 'fight').length;
    const fights = rooms.filter((x) => x.kind === 'fight').length;
    level = scale(d.levels[0] + Math.floor(((d.levels[1] - d.levels[0]) * fightNo) / fights));
    count = Math.max(1, rangeInt(r, d.enemies[0], d.enemies[1]) + (e.duo ? DUO.enemyDelta : 0)) + Math.min(CLIMB.maxExtraEnemies, Math.floor(climb / CLIMB.extraEnemyEvery));
  }
  const heavyMax = t.heavyMax === undefined ? Infinity : kind === 'boss' ? 0 : t.heavyMax;
  const table = t.table.filter((x) => !x.notAt?.includes(d.id));
  const picks: EncounterEntry[] = [];
  for (let i = 0; i < count; i++) {
    const heavy = picks.filter((p) => p.heavy).length;
    const pool = heavy >= heavyMax ? table.filter((x) => !x.heavy) : table;
    picks.push(pickWeighted(r, pool.length ? pool : table));
  }
  const cells = placeAll(r, picks, d.gridCols, enemies);
  cells.forEach((cell, i) => add(picks[i].speciesId, level, cell, undefined, climb ? ramp(100) : undefined, ramp(d.enemyPowerPct * (e.duo ? DUO.powerMult : 1))));
  return { index, run, slot, kind, seed, enemies, rules };
}

/** The party as it stands before encounter `resolved`: fainted creatures stay out until a Rest stop. */
export function currentParty(e: ExpeditionState): CreatureInstance[] {
  return e.partySnapshot.filter((p) => (e.hp[p.uid] ?? 0) > 0).map((p) => ({ ...p, hp: e.hp[p.uid], sp: spOf(e, p.uid) }));
}

export function battleFor(e: ExpeditionState, plan: EncounterPlan, frames = false): BattleResult {
  return runBattle(currentParty(e), plan.enemies, plan.seed, { rules: plan.rules, frames });
}

/** Re-run the fight that wiped the party, with frames, for "Watch the wipe". */
export function wipeBattle(e: ExpeditionState): { plan: EncounterPlan; result: BattleResult } | null {
  if (e.wipedOn === undefined || !e.wipeHp) return null;
  const plan = planEncounter(e, e.wipedOn);
  return { plan, result: battleFor({ ...e, hp: e.wipeHp, sp: e.wipeSp ?? e.sp }, plan, true) };
}

/**
 * A replay source for the fight that wiped the party, or for the encounter in
 * progress. Other past fights aren't replayable: their starting HP isn't kept.
 */
export function expeditionReplay(e: ExpeditionState, which: 'wipe' | 'current'): ReplaySource | null {
  const index = which === 'wipe' ? e.wipedOn : isOver(e) ? undefined : e.resolved;
  const hp = which === 'wipe' ? e.wipeHp : e.hp;
  const sp = which === 'wipe' ? e.wipeSp ?? e.sp : e.sp;
  if (index === undefined || !hp) return null;
  const plan = planEncounter(e, index);
  if (plan.kind === 'rest') return null;
  return {
    title: `${instanceOf(e).name} · ${difficulty(e.difficulty).name} · ${encounterLabel(e, index)}`,
    party: currentParty({ ...e, hp, sp }),
    enemies: plan.enemies,
    seed: plan.seed,
    rules: plan.rules,
  };
}

/** The room an encounter index is in. */
export function roomAt(e: LapKey, index: number): Room {
  const len = roomsOf(e).length;
  return lapRooms(e, Math.floor(index / len))[index % len];
}

/** Run and room labels for an encounter index, e.g. "Run 2 · Ram Run (6/9)". */
export function encounterLabel(e: LapKey, index: number): string {
  const len = roomsOf(e).length;
  return `Run ${Math.floor(index / len) + 1} · ${roomAt(e, index).name} (${(index % len) + 1}/${len})`;
}

function xpFor(plan: EncounterPlan): number {
  let xp = 0;
  for (const en of plan.enemies) xp += enemyXp(en.level);
  return plan.kind === 'boss' ? xp * BOSS_XP_MULT : xp;
}

function seedsFor(plan: EncounterPlan): number {
  let s = 0;
  for (const en of plan.enemies) s += EXPEDITION.seedsBase + EXPEDITION.seedsPerLevel * en.level;
  return plan.kind === 'boss' ? s * EXPEDITION.bossSeedMult : s;
}

/** Resolve the next encounter. Returns the new state and what happened. */
export function resolveNext(e: ExpeditionState): { state: ExpeditionState; result: EncounterResult } {
  if (isOver(e)) throw new Error('Expedition is over');
  const plan = planEncounter(e, e.resolved);
  const next: ExpeditionState = { ...e, hp: { ...e.hp }, sp: { ...(e.sp ?? fullSp(e.partySnapshot)) }, results: [...e.results] };
  const sp = next.sp!;
  let result: EncounterResult;
  if (plan.kind === 'rest') {
    for (const p of next.partySnapshot) {
      const max = maxHpOf(p);
      next.hp[p.uid] = Math.min(max, (next.hp[p.uid] ?? 0) + Math.floor((max * EXPEDITION.restHealPct) / 100));
      const cap = Math.max(0, spellCapOf(p));
      sp[p.uid] = Math.min(cap, spOf(e, p.uid) + Math.floor((cap * SPELLPOWER.restPct) / 100));
    }
    result = { index: plan.index, run: plan.run, slot: plan.slot, kind: 'rest', won: true, ticks: 0, seeds: 0, xp: 0, party: [] };
    next.encountersCleared += 1;
  } else {
    const r = battleFor(e, plan);
    const won = r.winner === 'player';
    for (const c of r.finalState.combatants) {
      if (c.side !== 'player') continue;
      next.hp[c.id] = c.alive ? c.hp : 0;
      // Fainted creatures keep the SP they had; standing ones get a little back after a win.
      const back = won && c.alive ? SPELLPOWER.afterWin : 0;
      sp[c.id] = Math.max(0, Math.min(c.spMax, c.sp + back));
    }
    const seeds = won ? seedsFor(plan) : 0;
    const party = currentParty(e).map((p) => p.uid);
    result = { index: plan.index, run: plan.run, slot: plan.slot, kind: plan.kind, won, ticks: r.ticks, seeds, xp: won ? xpFor(plan) : 0, party };
    const inst = instanceOf(e);
    const room = lapRooms(e, plan.run)[plan.slot];
    if (plan.kind === 'boss') result.bossId = roomBoss(inst, room);
    const level = Math.max(1, ...plan.enemies.map((x) => x.level));
    result.enemyLevel = level;
    if (won) {
      const egg = rollEncounterEgg({ rng: hash(e.seed ^ 0x0e66e66e, plan.index) }, roomType(inst, room), level, plan.kind === 'boss');
      if (egg) result.egg = egg;
      // Raid bosses always roll on the better boss table.
      const high = e.difficulty === 'heroic' || e.difficulty === 'mythic' || inst.kind === 'raid';
      const loot = rollEncounterLoot({ rng: hash(e.seed ^ 0x6ea7d20b, plan.index) }, level, plan.kind === 'boss', high);
      if (loot) result.loot = loot;
    }
    if (won) {
      next.encountersCleared += 1;
      next.seedsEarned += seeds;
    } else {
      next.wipedOn = plan.index;
      next.wipeHp = { ...e.hp };
      next.wipeSp = { ...(e.sp ?? fullSp(e.partySnapshot)) };
    }
  }
  next.resolved += 1;
  // A climb carries HP and SP into the next lap. Beating the boss gives standing
  // creatures a breather; only rest stops revive the fainted.
  if (result.won && plan.slot === roomsOf(e).length - 1) {
    next.runsCompleted += 1;
    if (!next.autoRepeat) next.completed = true;
    else {
      for (const p of next.partySnapshot) {
        const hp = next.hp[p.uid] ?? 0;
        if (hp > 0) next.hp[p.uid] = Math.min(maxHpOf(p), hp + Math.floor((maxHpOf(p) * CLIMB.bossHealPct) / 100));
      }
    }
  }
  next.results.push(result);
  if (next.results.length > RESULTS_KEPT) next.results.splice(0, next.results.length - RESULTS_KEPT);
  return { state: next, result };
}

/** Encounters whose 90 seconds have passed. */
export function dueCount(e: ExpeditionState, now: number): number {
  return Math.max(0, Math.floor((now - e.startedAt) / EXPEDITION.encounterMs));
}

/** ms into the encounter that is currently playing, and its total length. */
export function encounterClock(e: ExpeditionState, now: number): { elapsed: number; total: number } {
  const total = EXPEDITION.encounterMs;
  return { elapsed: Math.min(total, Math.max(0, now - e.startedAt - e.resolved * total)), total };
}

export type CatchUp = { state: ExpeditionState; results: EncounterResult[]; capped: boolean };

/**
 * Resolve every encounter that is due at `now`, stopping at a wipe or the end
 * of a non-repeating run. Offline progress is capped at 8 hours; time beyond
 * the cap is dropped by moving the run's clock forward.
 */
export function catchUp(e: ExpeditionState, now: number): CatchUp {
  let state = e;
  const results: EncounterResult[] = [];
  if (isOver(state)) return { state, results, capped: false };
  const due = dueCount(state, now);
  const target = Math.min(due, state.resolved + MAX_OFFLINE_ENCOUNTERS);
  const capped = due > target;
  if (capped) state = { ...state, startedAt: now - target * EXPEDITION.encounterMs };
  while (state.resolved < target && !isOver(state)) {
    const step = resolveNext(state);
    state = step.state;
    results.push(step.result);
  }
  return { state, results, capped };
}
