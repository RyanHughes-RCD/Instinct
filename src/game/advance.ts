// Moving the game forward in time: encounters (with their XP, Bond, Seeds,
// eggs, boss clears and tamer XP), hatches, scouting trips and the Bond
// Hearth. Events are processed strictly in time order, so advancing in one
// big step or many small ones gives the same result on any device.

import { TUTORIAL_GATE } from '../data/onboarding';
import { ENEMY_TYPES, EXPEDITION, difficulty, type DifficultyId } from '../data/expeditions';
import { WILD_BIOMES } from '../data/wild';
import { hash } from '../sim/rng';
import { BOND_XP_PER_WIN, TAMER_XP } from '../data/progression';
import {
  MAX_OFFLINE_ENCOUNTERS, dueCount, fullHp, fullSp, isOver, resolveNext, type EncounterResult, type ExpeditionState,
} from './expedition';
import { addEggs, creditHearth, finishHatches, finishScouts, refreshUnlocks, trainingShare, tripEnds, type Hatched, type ScoutReward } from './den';
import { addBondXp, addCreatureXp, addTamerXp, displayName } from './progression';
import { addLoot, loadoutOf } from './loot';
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
  // Creature XP, split across the creatures that fought; Bond XP for each of them.
  const fighters = r.party.filter((uid) => next.roster.some((c) => c.uid === uid));
  if (fighters.length && r.xp > 0) {
    const each = Math.floor(r.xp / fighters.length);
    next = {
      ...next,
      roster: next.roster.map((c) => {
        if (!fighters.includes(c.uid)) return c;
        const { creature, levels } = addCreatureXp(c, each);
        if (levels > 0) sum.levelUps.push({ uid: c.uid, name: displayName(c), level: creature.level });
        return addBondXp(creature, BOND_XP_PER_WIN).creature;
      }),
    };
    next = trainingShare(next, r.xp);
  }
  if (r.loot) {
    const l = addLoot(next, r.loot);
    next = l.state;
    sum.items += l.items.length;
    sum.runes += l.runes.length;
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
    let xp = TAMER_XP.bossKill[d];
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

/** Between auto-repeat runs the party snapshot catches up with levels, Bond and evolution (habits stay). */
function refreshSnapshot(e: ExpeditionState, roster: OwnedCreature[]): ExpeditionState {
  const partySnapshot = e.partySnapshot.map((p) => {
    const c = roster.find((x) => x.uid === p.uid);
    if (!c) return p;
    const { gear: _old, ...rest } = p;
    const gear = loadoutOf(c);
    return { ...rest, level: c.level, bond: c.bond, evolved: c.evolved, slotsLost: c.slotsLost, attune: c.attune, ...(gear ? { gear } : {}) };
  });
  return { ...e, partySnapshot, hp: fullHp(partySnapshot), sp: fullSp(partySnapshot) };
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
