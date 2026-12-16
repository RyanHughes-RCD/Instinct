// Run results: what the post-run splash shows when a run ended while the
// player was away (a wipe, or a finished run). Pure: built from the state
// after catching up and the catch-up summary.

import { GEAR_RARITIES } from '../data/gear';
import { DIFFICULTIES } from '../data/expeditions';
import { MAX_LEVEL, xpToNext } from '../data/progression';
import type { ProgressSummary } from './advance';
import { encounterLabel, instanceOf, type ExpeditionState } from './expedition';
import type { GearItem, RuneItem } from './loot';
import { displayName, rankProgress } from './progression';
import type { GameState } from './store';

export type ResultsMember = {
  uid: string;
  name: string;
  speciesId: string;
  shiny: boolean;
  levelFrom: number;
  level: number;
  /** Percent of the way to the next level (100 at max level). */
  xpPct: number;
  bond: number;
};

export type RunResults = {
  outcome: 'wiped' | 'complete';
  /** "Ironhide Warcamp · Novice", plus "· Duo" / "· Climb". */
  place: string;
  scene: string;
  /** "Wiped on Run 3 · Ram Run (6/9)" or "Boss defeated". */
  headline: string;
  awayMs: number;
  party: ResultsMember[];
  /** Big numbers: rooms cleared, laps, Seeds. */
  stats: { label: string; value: string }[];
  /** One-line news: first clears, rank ups, unlocks, eggs, hatches, Moonstones. */
  highlights: string[];
  rank: { rank: number; gained: number; pct: number };
  /** Best first. */
  items: GearItem[];
  runes: RuneItem[];
};

/** True when catching up ended the run, so the results splash should show. */
export function runEnded(s: ProgressSummary): boolean {
  return s.wiped || s.completed;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function runResults(st: GameState, e: ExpeditionState, s: ProgressSummary): RunResults {
  const inst = instanceOf(e);
  const diff = DIFFICULTIES.find((d) => d.id === e.difficulty)?.name ?? e.difficulty;
  const place = [inst.name, diff, e.duo && 'Duo', e.autoRepeat && 'Climb'].filter(Boolean).join(' · ');
  const wiped = e.wipedOn !== undefined;

  const party: ResultsMember[] = [];
  for (const p of e.partySnapshot) {
    const c = st.roster.find((x) => x.uid === p.uid);
    if (!c) continue;
    party.push({
      uid: c.uid,
      name: displayName(c),
      speciesId: c.speciesId,
      shiny: !!c.shiny,
      levelFrom: Math.min(c.level, s.startLevels[c.uid] ?? c.level),
      level: c.level,
      xpPct: c.level >= MAX_LEVEL ? 100 : Math.round((100 * c.xp) / xpToNext(c.level)),
      bond: c.bond,
    });
  }

  const stats = [
    { label: 'Rooms cleared', value: String(e.encountersCleared) },
    ...(e.autoRepeat ? [{ label: 'Laps', value: String(e.runsCompleted + (wiped ? 1 : 0)) }] : []),
    { label: 'Seeds', value: `+${e.seedsEarned}` },
  ];

  const highlights: string[] = [];
  for (const c of s.newClears) highlights.push(`First ${c} boss clear!`);
  if (s.partySizeAfter > s.partySizeBefore) highlights.push(`Party size ${s.partySizeAfter} unlocked`);
  if (s.stageAfter > s.stageBefore) highlights.push('New habit pieces unlocked');
  if (s.moonstones > 0) highlights.push(`+${s.moonstones} Moonstones`);
  if (s.eggsFound > 0) highlights.push(`${plural(s.eggsFound, 'egg')} found${s.eggsSold ? ` (${s.eggsSold} sold: the nest is full)` : ''}`);
  for (const x of s.hatched) highlights.push(`${x.name} hatched${x.firstCatch ? ' · first catch!' : ''}`);
  if (s.capped) highlights.push('Offline progress is capped at 8 hours');

  const rp = rankProgress(st.tamer.xp);
  const rarity = (i: GearItem) => GEAR_RARITIES.indexOf(i.rarity);
  const items = [...s.found.items].sort((a, b) => rarity(b) - rarity(a) || b.level - a.level);

  return {
    outcome: wiped ? 'wiped' : 'complete',
    place,
    scene: inst.scene,
    headline: wiped ? `Wiped on ${encounterLabel(e, e.wipedOn!)}` : 'Boss defeated',
    awayMs: s.awayMs,
    party,
    stats,
    highlights,
    rank: { rank: rp.rank, gained: s.ranksGained, pct: rp.need ? Math.round((100 * rp.into) / rp.need) : 100 },
    items,
    runes: [...s.found.runes],
  };
}
