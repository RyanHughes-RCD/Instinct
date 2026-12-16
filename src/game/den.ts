// The Den: station assignments, Hatchery, Training Grounds, Bond Hearth,
// Scouting Board, capacity, training, release and Wild Habit extraction.
// Pure: each operation takes the game state (and `now`) and returns a new
// state or an error message.

import {
  DEN_CAPACITY, EGG_CAP, EXTRA_EGG_SEEDS, HATCH_BOND, HATCH_COST, HATCH_LEVEL_SHARE, HATCH_MS, HEARTH_BOND_MS,
  RELEASE_SEEDS, SCOUT_EGG_PCT_PER_HOUR, SCOUT_FAMILY_BONUS, SCOUT_HOURS, SCOUT_MAX_CREATURES, SCOUT_SEEDS_PER_HOUR,
  STATIONS, TRAIN_COST_PER_LEVEL, TRAINING_SHARE, type StationId,
} from '../data/den';
import { MAX_LEVEL, TAMER_XP } from '../data/progression';
import { blueprint } from '../data/registry';
import { WILD_BIOMES } from '../data/wild';
import { attuneCost } from '../data/spellpower';
import { hash, nextFloat } from '../sim/rng';
import {
  addBondXp, addCreatureXp, addTamerXp, deriveUnlocks, displayName, scoutingBonusSlots,
} from './progression';
import { GEAR } from '../data/gear';
import type { RuneId } from '../data/types';
import { addLoot, rollRune, stripCreature } from './loot';
import { MOONSTONES } from '../data/banners';
import { grantMoonstones, releaseEssence } from './banners';
import { defaultHabits, newCreature, type OwnedCreature } from './roster';
import type { GameState } from './store';
import { eggHidden, rollWild, type Egg, type EggRoll } from './wild';
import { HATCH_RARITY_SHARE } from '../data/wild';

export type ScoutTrip = { id: string; uids: string[]; hours: number; startedAt: number; seed: number };

export type DenState = {
  capacity: number;
  /** Slots bought (or started with) per station. Scouting also gets rank bonus slots. */
  slots: Record<StationId, number>;
  /** Bond Hearth XP has been credited up to this time. */
  hearthSince: number;
  trips: ScoutTrip[];
};

export function initialDen(now: number): DenState {
  const slots = Object.fromEntries(STATIONS.map((s) => [s.id, s.startSlots])) as Record<StationId, number>;
  return { capacity: DEN_CAPACITY.start, slots, hearthSince: now, trips: [] };
}

export const FIRST_CATCH_SEEDS = 50;

type Result = GameState | string;

export function stationDef(id: StationId) {
  return STATIONS.find((s) => s.id === id)!;
}

export function stationSlots(st: GameState, id: StationId): number {
  const def = stationDef(id);
  const bonus = id === 'scouting' ? scoutingBonusSlots(st.tamer.rank) : 0;
  return Math.min(def.maxSlots, st.den.slots[id] + bonus);
}

export function stationMembers(st: GameState, id: 'training' | 'hearth'): OwnedCreature[] {
  return st.roster.filter((c) => c.station === id);
}

export function inParty(st: GameState, uid: string): boolean {
  return st.party.some((p) => p.uid === uid);
}

/** Creatures out scouting can't do anything else until they return. */
export function isScouting(st: GameState, uid: string): boolean {
  return st.den.trips.some((t) => t.uids.includes(uid));
}

function withCreature(st: GameState, uid: string, f: (c: OwnedCreature) => OwnedCreature): GameState {
  return { ...st, roster: st.roster.map((c) => (c.uid === uid ? f(c) : c)) };
}

function newId(st: GameState, prefix: string): [string, GameState] {
  return [`${prefix}${st.nextId}`, { ...st, nextId: st.nextId + 1 }];
}

// ---------------------------------------------------------------- stations

/** Credit Bond Hearth XP up to `now` (call before changing who sits there). */
export function creditHearth(st: GameState, now: number): GameState {
  const steps = Math.floor((now - st.den.hearthSince) / HEARTH_BOND_MS);
  if (steps <= 0) return st;
  let next: GameState = { ...st, den: { ...st.den, hearthSince: st.den.hearthSince + steps * HEARTH_BOND_MS } };
  for (const c of stationMembers(st, 'hearth')) next = withCreature(next, c.uid, (x) => addBondXp(x, steps).creature);
  return next;
}

export function assignStation(st: GameState, uid: string, station: 'training' | 'hearth' | null, now: number): Result {
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return 'No such creature';
  if (inParty(st, uid)) return 'Bench it first: party creatures can’t work a station';
  if (isScouting(st, uid)) return 'It’s out scouting';
  if (station && c.station !== station && stationMembers(st, station).length >= stationSlots(st, station)) {
    return `${stationDef(station).name} is full`;
  }
  const credited = creditHearth(st, now);
  return withCreature(credited, uid, (x) => {
    const { station: _old, ...rest } = x;
    return station ? { ...rest, station } : rest;
  });
}

export function upgradeStation(st: GameState, id: StationId): Result {
  const def = stationDef(id);
  const have = st.den.slots[id];
  if (stationSlots(st, id) >= def.maxSlots) return `${def.name} is fully upgraded`;
  const cost = def.upgradeCost(have);
  if (st.tamer.seeds < cost) return `Needs ${cost} Seeds`;
  return { ...st, tamer: { ...st.tamer, seeds: st.tamer.seeds - cost }, den: { ...st.den, slots: { ...st.den.slots, [id]: have + 1 } } };
}

export function capacityCost(st: GameState): number | null {
  return st.den.capacity >= DEN_CAPACITY.max ? null : DEN_CAPACITY.cost(st.den.capacity);
}

export function expandCapacity(st: GameState): Result {
  const cost = capacityCost(st);
  if (cost === null) return 'The Den is at full size';
  if (st.tamer.seeds < cost) return `Needs ${cost} Seeds`;
  return { ...st, tamer: { ...st.tamer, seeds: st.tamer.seeds - cost }, den: { ...st.den, capacity: st.den.capacity + DEN_CAPACITY.step } };
}

/** Training Grounds: trainees share 50% of the XP the active party just earned. */
export function trainingShare(st: GameState, partyXp: number): GameState {
  const trainees = stationMembers(st, 'training');
  if (!trainees.length || partyXp <= 0) return st;
  const each = Math.floor((partyXp * TRAINING_SHARE) / trainees.length);
  let next = st;
  for (const c of trainees) next = withCreature(next, c.uid, (x) => addCreatureXp(x, each).creature);
  return next;
}

// ---------------------------------------------------------------- eggs and hatching

/** Add found eggs; beyond the cap they are sold for Seeds. Hidden eggs mark their species seen only when they hatch. */
export function addEggs(st: GameState, rolls: EggRoll[], now: number): { state: GameState; kept: number; sold: number } {
  let next = st;
  let kept = 0;
  let sold = 0;
  for (const roll of rolls) {
    if (!eggHidden(roll)) next = { ...next, bestiary: { ...next.bestiary, [roll.speciesId]: { caught: next.bestiary[roll.speciesId]?.caught ?? false, seen: true } } };
    if (next.eggs.length >= EGG_CAP) {
      next = { ...next, tamer: { ...next.tamer, seeds: next.tamer.seeds + EXTRA_EGG_SEEDS } };
      sold++;
      continue;
    }
    const [id, n2] = newId(next, 'egg');
    next = { ...n2, eggs: [...n2.eggs, { ...roll, id, foundAt: now }] };
    kept++;
  }
  return { state: next, kept, sold };
}

export function hatchingNow(st: GameState): Egg[] {
  return st.eggs.filter((e) => e.hatchAt !== undefined);
}

export function startHatch(st: GameState, eggId: string, now: number): Result {
  const egg = st.eggs.find((e) => e.id === eggId);
  if (!egg) return 'No such egg';
  if (egg.hatchAt !== undefined) return 'Already hatching';
  if (hatchingNow(st).length >= stationSlots(st, 'hatchery')) return 'The Hatchery is full';
  if (st.tamer.seeds < HATCH_COST) return `Hatching costs ${HATCH_COST} Seeds`;
  return {
    ...st,
    tamer: { ...st.tamer, seeds: st.tamer.seeds - HATCH_COST },
    eggs: st.eggs.map((e) => (e.id === eggId ? { ...e, hatchAt: now + HATCH_MS } : e)),
  };
}

export function discardEgg(st: GameState, eggId: string): GameState {
  return { ...st, eggs: st.eggs.filter((e) => e.id !== eggId || e.hatchAt !== undefined) };
}

/**
 * Hatched level: a share of the average level of your top 5 creatures, set by
 * the egg's hatch rarity (60 / 80 / 100%; old eggs 70%), at least the egg's level.
 */
export function hatchLevel(st: GameState, egg: Pick<Egg, 'level' | 'hatchRarity'>): number {
  const top = [...st.roster].map((c) => c.level).sort((a, b) => b - a).slice(0, 5);
  const avg = top.length ? top.reduce((a, b) => a + b, 0) / top.length : 1;
  const share = egg.hatchRarity ? HATCH_RARITY_SHARE[egg.hatchRarity] : HATCH_LEVEL_SHARE;
  return Math.min(MAX_LEVEL, Math.max(egg.level, Math.floor(avg * share)));
}

export type Hatched = { uid: string; name: string; firstCatch: boolean };

/** Hatch every egg whose time is up, while the Den has room. */
export function finishHatches(st: GameState, now: number): { state: GameState; hatched: Hatched[] } {
  let next = st;
  const hatched: Hatched[] = [];
  const ready = st.eggs.filter((e) => e.hatchAt !== undefined && e.hatchAt <= now).sort((a, b) => a.hatchAt! - b.hatchAt! || (a.id < b.id ? -1 : 1));
  for (const egg of ready) {
    if (next.roster.length >= next.den.capacity) break;
    const sp = blueprint(egg.speciesId);
    const [uid, n2] = newId(next, 'c');
    const c: OwnedCreature = {
      ...newCreature(uid, egg.speciesId, hatchLevel(n2, egg), HATCH_BOND, defaultHabits(sp, n2.unlocks.stage)),
      ...(egg.wildHabit ? { wildHabit: { ...egg.wildHabit } } : {}),
      ...(egg.shiny ? { shiny: true } : {}),
    };
    const firstCatch = !n2.bestiary[egg.speciesId]?.caught;
    next = {
      ...n2,
      roster: [...n2.roster, c],
      eggs: n2.eggs.filter((e) => e.id !== egg.id),
      bestiary: { ...n2.bestiary, [egg.speciesId]: { seen: true, caught: true } },
    };
    if (firstCatch) {
      const t = addTamerXp(next.tamer, TAMER_XP.firstCatch).tamer;
      next = grantMoonstones(refreshUnlocks({ ...next, tamer: { ...t, seeds: t.seeds + FIRST_CATCH_SEEDS } }), MOONSTONES.firstCatch);
    }
    hatched.push({ uid, name: sp.name, firstCatch });
  }
  return { state: next, hatched };
}

export function refreshUnlocks(st: GameState): GameState {
  return { ...st, unlocks: deriveUnlocks(st) };
}

// ---------------------------------------------------------------- scouting

export function startScout(st: GameState, uids: string[], hours: number, now: number): Result {
  if (!SCOUT_HOURS.includes(hours)) return 'Pick 1, 4 or 8 hours';
  if (!uids.length || uids.length > SCOUT_MAX_CREATURES) return `Send 1 or ${SCOUT_MAX_CREATURES} creatures`;
  if (st.den.trips.length >= stationSlots(st, 'scouting')) return 'Every Scouting slot is busy';
  for (const uid of uids) {
    if (!st.roster.some((c) => c.uid === uid)) return 'No such creature';
    if (inParty(st, uid)) return 'Bench it first: party creatures can’t scout';
    if (isScouting(st, uid)) return 'Already out scouting';
  }
  let next = creditHearth(st, now);
  for (const uid of uids) {
    next = withCreature(next, uid, (x) => {
      const { station: _s, ...rest } = x;
      return rest;
    });
  }
  const [id, n2] = newId(next, 'trip');
  const seed = hash(Math.floor(now / 1000) >>> 0, n2.nextId);
  return { ...n2, den: { ...n2.den, trips: [...n2.den.trips, { id, uids: [...uids], hours, startedAt: now, seed }] } };
}

export function tripEnds(t: ScoutTrip): number {
  return t.startedAt + t.hours * 3600_000;
}

export type ScoutReward = { seeds: number; eggs: EggRoll[]; runes: RuneId[] };

/** What a trip brings back: Seeds and eggs, 25% more for a same-family pair. Deterministic from its seed. */
export function scoutReward(st: GameState, t: ScoutTrip): ScoutReward {
  const members = t.uids.map((u) => st.roster.find((c) => c.uid === u)).filter((c): c is OwnedCreature => !!c);
  const fams = members.map((c) => blueprint(c.speciesId).family);
  const bonus = fams.length === 2 && fams[0] === fams[1] ? 1 + SCOUT_FAMILY_BONUS : 1;
  const seeds = Math.floor(SCOUT_SEEDS_PER_HOUR * t.hours * members.length * bonus);
  const r = { rng: t.seed };
  const level = Math.max(1, Math.floor(members.reduce((a, c) => a + c.level, 0) / Math.max(1, members.length)));
  const pool = [...new Set(Object.values(WILD_BIOMES).flat())].sort();
  const eggs: EggRoll[] = [];
  for (let h = 0; h < t.hours; h++) {
    if (nextFloat(r) * 100 < SCOUT_EGG_PCT_PER_HOUR * bonus) {
      const egg = rollWild(r, pool, level, 'scout');
      if (egg) eggs.push(egg);
    }
  }
  // Runes come from their own stream, so adding them (M9) didn't change any trip's eggs.
  const rr = { rng: hash(t.seed, 0x5c0a7) };
  const runes = nextFloat(rr) * 100 < GEAR.scoutRuneChancePct ? [rollRune(rr)] : [];
  return { seeds, eggs, runes };
}

/** Bring home every trip that has ended. */
export function finishScouts(st: GameState, now: number): { state: GameState; rewards: (ScoutReward & { names: string[] })[] } {
  let next = st;
  const rewards: (ScoutReward & { names: string[] })[] = [];
  for (const t of st.den.trips.filter((x) => tripEnds(x) <= now).sort((a, b) => tripEnds(a) - tripEnds(b))) {
    const rew = scoutReward(next, t);
    next = { ...next, tamer: { ...next.tamer, seeds: next.tamer.seeds + rew.seeds }, den: { ...next.den, trips: next.den.trips.filter((x) => x.id !== t.id) } };
    next = addEggs(next, rew.eggs, tripEnds(t)).state;
    if (rew.runes.length) next = addLoot(next, { items: [], runes: rew.runes }).state;
    rewards.push({ ...rew, names: t.uids.map((u) => { const c = next.roster.find((x) => x.uid === u); return c ? displayName(c) : u; }) });
  }
  return { state: next, rewards };
}

// ---------------------------------------------------------------- creatures

export function trainCost(c: OwnedCreature): number {
  return TRAIN_COST_PER_LEVEL * c.level;
}

/** Spend Seeds for one level on a benched creature. */
export function trainLevel(st: GameState, uid: string): Result {
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return 'No such creature';
  if (inParty(st, uid)) return 'Only benched creatures can be trained';
  if (c.level >= MAX_LEVEL) return 'Already max level';
  const cost = trainCost(c);
  if (st.tamer.seeds < cost) return `Needs ${cost} Seeds`;
  return withCreature({ ...st, tamer: { ...st.tamer, seeds: st.tamer.seeds - cost } }, uid, (x) => ({ ...x, level: x.level + 1, xp: 0 }));
}

/** Seeds for this creature's next Attunement rank, or null at the max. */
export function attuneCostOf(c: OwnedCreature): number | null {
  return attuneCost(c.attune ?? 0);
}

/** Attunement: +1 spell capacity for Seeds. Works on party members too; a run in progress keeps its snapshot. */
export function attune(st: GameState, uid: string): Result {
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return 'No such creature';
  const cost = attuneCostOf(c);
  if (cost === null) return 'Fully attuned';
  if (st.tamer.seeds < cost) return `Needs ${cost} Seeds`;
  return withCreature({ ...st, tamer: { ...st.tamer, seeds: st.tamer.seeds - cost } }, uid, (x) => ({ ...x, attune: (x.attune ?? 0) + 1 }));
}

export function releaseSeeds(c: OwnedCreature): number {
  return RELEASE_SEEDS[blueprint(c.speciesId).rarity];
}

export function release(st: GameState, uid: string): Result {
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return 'No such creature';
  if (inParty(st, uid)) return 'Bench it before releasing it';
  if (isScouting(st, uid)) return 'It’s out scouting';
  if (st.roster.length <= 2) return 'Keep at least 2 creatures';
  // Its gear and runes go back to the inventory; a duplicate also pays Essence (M10).
  const essence = releaseEssence(st, c);
  st = stripCreature(st, uid);
  return {
    ...st,
    banners: { ...st.banners, essence: st.banners.essence + essence },
    roster: st.roster.filter((x) => x.uid !== uid),
    presets: st.presets.map((p) => ({ ...p, party: p.party.filter((s) => s.uid !== uid) })),
    tamer: { ...st.tamer, seeds: st.tamer.seeds + releaseSeeds(c) },
  };
}

/**
 * Extract a Wild Habit: its condition, target and action unlock account-wide.
 * The creature permanently loses a slot (cap never below 2) and its Bond resets.
 * The habit stays on the creature as a normal habit.
 */
export function extractWildHabit(st: GameState, uid: string): Result {
  const c = st.roster.find((x) => x.uid === uid);
  if (!c?.wildHabit) return 'It has no Wild Habit';
  const w = c.wildHabit;
  const extra = [...new Set([...st.extraUnlocks, w.condition, w.target, w.action])].sort();
  const next = withCreature({ ...st, extraUnlocks: extra }, uid, (x) => {
    const { wildHabit: _w, ...rest } = x;
    return { ...rest, slotsLost: (x.slotsLost ?? 0) + 1, bond: 0, bondXp: 0, habits: [{ ...w }, ...x.habits] };
  });
  return refreshUnlocks(next);
}
