// Moving the game forward in time: encounters (with their XP, Bond, Seeds,
// eggs, boss clears and tamer XP), hatches, scouting trips and the Bond
// Hearth. Events are processed strictly in time order, so advancing in one
// big step or many small ones gives the same result on any device.

import { TUTORIAL_GATE } from '../data/onboarding';
import { ENEMY_TYPES, EXPEDITION, difficulty, type DifficultyId } from '../data/expeditions';
import { WILD_BIOMES } from '../data/wild';
import { hash } from '../sim/rng';
import { BOND_XP_PER_WIN, TAMER_XP, xpGapMult } from '../data/progression';
import { MOONSTONES } from '../data/banners';
import {
  MAX_OFFLINE_ENCOUNTERS, dueCount, fullSp, isOver, resolveNext, type EncounterResult, type ExpeditionState,
} from './expedition';
import { addEggs, creditHearth, finishHatches, finishScouts, refreshUnlocks, trainingShare, tripEnds, type Hatched, type ScoutReward } from './den';
import { addBondXp, addCreatureXp, addTamerXp, displayName } from './progression';
import { addLoot, loadoutOf, type GearItem, type RuneItem } from './loot';
import { bossMoonstones } from './banners';
import type { OwnedCreature } from './roster';
import type { GameState } from './store';
import { rollWild } from './wild';

export type ProgressSummary = {
  awayMs: number;
  results: EncounterResult[];
  seeds: number;
  wins: number;
  runsCompleted: number;
  wiped: boolean;
  completed: boolean;
  capped: boolean;
  /** Difficulty names of first boss clears, e.g. "Novice". */
  newClears: string[];
  levelUps: { uid: string; name: string; level: number }[];
  ranksGained: number;
  rank: number;
  stageBefore: number;
  stageAfter: number;
  partySizeBefore: number;
  partySizeAfter: number;
  eggsFound: number;
  eggsSold: number;
  /** Gear and runes found (M9), and the names of any Legendaries. */
  items: number;
  runes: number;
  legendaries: string[];
  /** The gear and runes themselves, in the order found (for the run results screen). */
  found: { items: GearItem[]; runes: RuneItem[] };
  /** Each creature's level when the summary started, for "Lv 12 → 14". */
  startLevels: Record<string, number>;
  /** Moonstones earned (M10). */
  moonstones: number;
  hatched: Hatched[];
  scouts: (ScoutReward & { names: string[] })[];
};

function emptySummary(st: GameState, awayMs: number): ProgressSummary {
  return {
    awayMs, results: [], seeds: 0, wins: 0, runsCompleted: 0, wiped: false, completed: false, capped: false, newClears: [],
    moonstones: 0, levelUps: [], ranksGained: 0, rank: st.tamer.rank, stageBefore: st.unlocks.stage, stageAfter: st.unlocks.stage,
    partySizeBefore: st.unlocks.partySize, partySizeAfter: st.unlocks.partySize, eggsFound: 0, eggsSold: 0, items: 0, runes: 0, legendaries: [], hatched: [], scouts: [],
    found: { items: [], runes: [] }, startLevels: Object.fromEntries(st.roster.map((c) => [c.uid, c.level])),
  };
}

/** True if the summary has anything worth showing. */
export function hasNews(s: ProgressSummary): boolean {
  return s.results.length > 0 || s.hatched.length > 0 || s.scouts.length > 0 || s.capped;
}

const DIFF_NAMES: Record<DifficultyId, string> = { novice: 'Novice', veteran: 'Veteran', heroic: 'Heroic', mythic: 'Mythic' };

/** Apply one encounter's rewards to the account. */
function applyResult(st: GameState, e: ExpeditionState, r: EncounterResult, at: number, sum: ProgressSummary): GameState {
  let next: GameState = { ...st, tamer: { ...st.tamer, seeds: st.tamer.seeds + r.seeds } };
  sum.seeds += r.seeds;
  if (!r.won || r.kind === 'rest') return next;
  sum.wins += 1;
  if (e.tutorial && r.index === TUTORIAL_GATE && !next.onboarding.tutorialDone) {
    next = { ...next, onboarding: { ...next.onboarding, tutorialDone: true } };
  }
  // Creature XP, split across the creatures that fought, less for creatures well
  // above the enemies' level; Bond XP for each of them.
  const fighters = r.party.filter((uid) => next.roster.some((c) => c.uid === uid));
  if (fighters.length && r.xp > 0) {
    const share = r.xp / fighters.length;
    let earned = 0;
    next = {
      ...next,
      roster: next.roster.map((c) => {
        if (!fighters.includes(c.uid)) return c;
        const each = Math.floor(share * (r.enemyLevel === undefined ? 1 : xpGapMult(c.level - r.enemyLevel)));
        earned += each;
        const { creature, levels } = addCreatureXp(c, each);
        if (levels > 0) sum.levelUps.push({ uid: c.uid, name: displayName(c), level: creature.level });
        return addBondXp(creature, BOND_XP_PER_WIN).creature;
      }),
    };
    next = trainingShare(next, earned);
  }
  if (r.loot) {
    const l = addLoot(next, r.loot);
    next = l.state;
    sum.items += l.items.length;
    sum.runes += l.runes.length;
    sum.found.items.push(...l.items);
    sum.found.runes.push(...l.runes);
    sum.legendaries.push(...l.items.filter((i) => i.legendary).map((i) => i.name));
  }
  if (r.egg) {
    const a = addEggs(next, [r.egg], at);
    next = a.state;
    sum.eggsFound += a.kept;
    sum.eggsSold += a.sold;
  }
  if (r.kind === 'boss') {
    const d = e.difficulty as DifficultyId;
    // Raids have a boss per wing; each counts as a clear in its own dungeon.
    const bossId = r.bossId ?? e.bossId;
    const type = ENEMY_TYPES.find((x) => x.bossId === bossId)?.id ?? e.type;
    const have = next.bossClears[bossId] ?? [];
    // Boss kills pay tamer XP for the first few kills per difficulty each day
    // (counted on the same daily tally as the Moonstones, before this kill is added).
    const day = Math.floor(at / MOONSTONES.dayMs);
    const killsToday = next.banners.daily.day === day ? next.banners.daily.paid.filter((x) => x === d).length : 0;
    let xp = killsToday < TAMER_XP.dailyBossKills ? TAMER_XP.bossKill[d] : 0;
    if (!have.includes(d)) {
      xp += TAMER_XP.firstClear[d];
      next = { ...next, bossClears: { ...next.bossClears, [bossId]: [...have, d] } };
      sum.newClears.push(DIFF_NAMES[d]);
      // A first clear always brings an egg from the biome.
      const egg = rollWild({ rng: hash(e.seed ^ 0xf1257c1e, r.index) }, WILD_BIOMES[type], difficulty(d).levels[1], type);
      if (egg) {
        const a = addEggs(next, [egg], at);
        next = a.state;
        sum.eggsFound += a.kept;
        sum.eggsSold += a.sold;
      }
    }
    next = bossMoonstones(next, d, !have.includes(d), at).state;
    const t = addTamerXp(next.tamer, xp);
    sum.ranksGained += t.ranksGained;
    // Each rank gained brings an egg from the biome.
    for (let i = 0; i < t.ranksGained; i++) {
      const egg = rollWild({ rng: hash(e.seed ^ 0x7a2c0de5, r.index * 8 + i) }, WILD_BIOMES[type], difficulty(d).levels[1], type);
      if (egg) {
        const a = addEggs(next, [egg], at);
        next = a.state;
        sum.eggsFound += a.kept;
        sum.eggsSold += a.sold;
      }
    }
    next = refreshUnlocks({ ...next, tamer: t.tamer });
  }
  return next;
}

/**
 * Between laps of a climb the party snapshot catches up with levels, Bond and
 * evolution (habits stay). HP and SP carry over: only rest stops heal.
 */
function refreshSnapshot(e: ExpeditionState, roster: OwnedCreature[]): ExpeditionState {
  const partySnapshot = e.partySnapshot.map((p) => {
    const c = roster.find((x) => x.uid === p.uid);
    if (!c) return p;
    const { gear: _old, ...rest } = p;
    const gear = loadoutOf(c);
    return { ...rest, level: c.level, bond: c.bond, evolved: c.evolved, slotsLost: c.slotsLost, attune: c.attune, ...(gear ? { gear } : {}) };
  });
  const cap = fullSp(partySnapshot);
  const sp = Object.fromEntries(partySnapshot.map((p) => [p.uid, Math.min(cap[p.uid], e.sp?.[p.uid] ?? cap[p.uid])]));
  return { ...e, partySnapshot, sp };
}

/** Advance everything to `now`. */
export function advance(st0: GameState, now: number): { state: GameState; summary: ProgressSummary } {
  const sum = emptySummary(st0, Math.max(0, now - st0.lastSeenAt));
  let st = st0;
  let e = st.expedition;
  // Offline cap: drop time beyond 8 hours of encounters.
  if (e && !isOver(e)) {
    const due = dueCount(e, now);
    const target = Math.min(due, e.resolved + MAX_OFFLINE_ENCOUNTERS);
    if (due > target) {
      sum.capped = true;
      e = { ...e, startedAt: now - target * EXPEDITION.encounterMs };
      st = { ...st, expedition: e };
    }
  }
  for (;;) {
    // The next thing that happens, in time order. Ties: hatches, then scouts, then the encounter.
    // A full Den holds hatching eggs until there is room.
    const room = st.roster.length < st.den.capacity;
    const hatchAt = room ? Math.min(...st.eggs.filter((x) => x.hatchAt !== undefined && x.hatchAt <= now).map((x) => x.hatchAt!), Infinity) : Infinity;
    const tripAt = Math.min(...st.den.trips.map(tripEnds).filter((t) => t <= now), Infinity);
    const cur = st.expedition;
    const encAt = cur && !isOver(cur) ? cur.startedAt + (cur.resolved + 1) * EXPEDITION.encounterMs : Infinity;
    const at = Math.min(hatchAt, tripAt, encAt <= now ? encAt : Infinity);
    if (at === Infinity) break;
    st = creditHearth(st, at);
    if (at === hatchAt) {
      const h = finishHatches(st, at);
      st = h.state;
      sum.hatched.push(...h.hatched);
      continue;
    }
    if (at === tripAt) {
      const f = finishScouts(st, at);
      st = f.state;
      sum.scouts.push(...f.rewards);
      continue;
    }
    const exp = st.expedition!;
    const runsBefore = exp.runsCompleted;
    const step = resolveNext(exp);
    st = applyResult(st, exp, step.result, at, sum);
    let ne = step.state;
    if (ne.runsCompleted > runsBefore && !ne.completed) ne = refreshSnapshot(ne, st.roster);
    sum.results.push(step.result);
    st = { ...st, expedition: ne };
  }
  st = creditHearth(st, now);
  const e0 = st0.expedition;
  const e1 = st.expedition;
  if (e0 && e1) {
    sum.runsCompleted = e1.runsCompleted - e0.runsCompleted;
    sum.wiped = e1.wipedOn !== undefined && e0.wipedOn === undefined;
    sum.completed = e1.completed && !e0.completed;
  }
  sum.rank = st.tamer.rank;
  sum.stageAfter = st.unlocks.stage;
  sum.partySizeAfter = st.unlocks.partySize;
  sum.moonstones = st.banners.earned - st0.banners.earned;
  return { state: { ...st, lastSeenAt: now }, summary: sum };
}
