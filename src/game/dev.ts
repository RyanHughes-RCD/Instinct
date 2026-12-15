// Dev tools and test fixtures: the M2 sandbox (one of each MVP species at
// level 12) at a rank with most of the Unlock track open, plus small cheats.

import { RANK_XP } from '../data/progression';
import { TIPS } from '../data/onboarding';
import { refreshUnlocks } from './den';
import { addTamerXp } from './progression';
import { startingParty, startingRoster } from './roster';
import { initialState, type GameState } from './store';
import { addLoot, rollItem, rollRune } from './loot';
import { grantMoonstones } from './banners';

/** Rank 6 with Novice, Veteran and Heroic cleared: stage 7, party 3, 3×4 grid. */
export function sandboxState(now = 0): GameState {
  const base = initialState(now);
  const roster = startingRoster();
  return refreshUnlocks({
    ...base,
    tamer: { rank: 6, xp: RANK_XP[5], seeds: 0 },
    roster,
    // One of every species, with room to spare for hatching.
    den: { ...base.den, capacity: Math.max(base.den.capacity, roster.length + 10) },
    party: startingParty(),
    bossClears: { ironhide_behemoth: ['novice', 'veteran', 'heroic'] },
    bestiary: Object.fromEntries(roster.map((c) => [c.speciesId, { seen: true, caught: true }])),
    onboarding: { starter: 'sandbox', tutorialDone: true, tips: Object.keys(TIPS) },
  });
}

export function devAddSeeds(st: GameState, n: number): GameState {
  return { ...st, tamer: { ...st.tamer, seeds: st.tamer.seeds + n } };
}

/** Jump to the next rank. */
export function devRankUp(st: GameState): GameState {
  const need = RANK_XP[st.tamer.rank] ?? null;
  if (need === null) return st;
  return refreshUnlocks({ ...st, tamer: addTamerXp(st.tamer, need - st.tamer.xp).tamer });
}

/** Mark every MVP boss cleared at a difficulty (and below). */
export function devClear(st: GameState, upTo: 'novice' | 'veteran' | 'heroic' | 'mythic'): GameState {
  const order = ['novice', 'veteran', 'heroic', 'mythic'] as const;
  const list = order.slice(0, order.indexOf(upTo) + 1);
  const bosses = ['ironhide_behemoth', 'broodmother', 'starwyrm_oracle', 'archskull'];
  const bossClears = { ...st.bossClears };
  for (const b of bosses) bossClears[b] = [...new Set([...(bossClears[b] ?? []), ...list])];
  return refreshUnlocks({ ...st, bossClears });
}

/** Dev: a handful of gear, runes, Dust and Moonstones to try the Loot and Banners screens with. */
export function devLoot(st: GameState): GameState {
  const r = { rng: 0x5eed };
  const rarities = ['common', 'uncommon', 'uncommon', 'rare', 'rare', 'legendary'] as const;
  const items = rarities.map((rarity) => rollItem(r, rarity, 12));
  const next = addLoot(st, { items, runes: [rollRune(r), rollRune(r), rollRune(r)] }).state;
  return grantMoonstones({ ...next, loot: { ...next.loot, dust: next.loot.dust + 200 } }, 2000);
}
