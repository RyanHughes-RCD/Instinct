// Banners (M10): Moonstones, pulls, pity, 10-pulls, the weekly featured pick,
// and Essence. Every pull is deterministic: its roll comes from the save's
// creation time and the running pull count, so the same save always pulls
// the same results.

import {
  BANNER_EPICS, BANNER_SPECIES, CREATURE_BANNER, ESSENCE_ATTUNE_PER_RANK, ESSENCE_RELEASE, GEAR_BANNER, MOONSTONES, PULL_COST,
} from '../data/banners';
import type { DifficultyId } from '../data/expeditions';
import { EXPEDITION } from '../data/expeditions';
import { LEGENDARIES, type GearRarity } from '../data/gear';
import { blueprint } from '../data/registry';
import { attuneCost } from '../data/spellpower';
import type { LegendaryId, Rarity } from '../data/types';
import { hash, nextFloat, nextInt, type RngState } from '../sim/rng';
import { addEggs } from './den';
import { rollHatchRarity } from './wild';
import { addLoot, rollItem, rollRune, type GearItem, type RuneItem } from './loot';
import type { OwnedCreature } from './roster';
import type { GameState } from './store';

export type BannerId = 'creature' | 'gear';

export type BannerState = {
  moonstones: number;
  /** Lifetime Moonstones earned (for the economy check and the UI). */
  earned: number;
  essence: number;
  creature: { pulls: number; sinceEpic: number; guaranteeFeatured: boolean };
  gear: { pulls: number; sinceLegendary: number };
  /** The day (days since epoch) and one entry per boss kill paid that day. */
  daily: { day: number; paid: DifficultyId[] };
};

export function initialBanners(): BannerState {
  return {
    moonstones: 0, earned: 0, essence: 0,
    creature: { pulls: 0, sinceEpic: 0, guaranteeFeatured: false },
    gear: { pulls: 0, sinceLegendary: 0 },
    daily: { day: -1, paid: [] },
  };
}

// ---------------------------------------------------------------- earning

export function grantMoonstones(st: GameState, n: number): GameState {
  if (n <= 0) return st;
  return { ...st, banners: { ...st.banners, moonstones: st.banners.moonstones + n, earned: st.banners.earned + n } };
}

/** Moonstones for a boss kill at `at`: the first clear per difficulty, plus the first few kills per difficulty each day. */
export function bossMoonstones(st: GameState, difficulty: DifficultyId, firstClear: boolean, at: number): { state: GameState; gained: number } {
  let gained = firstClear ? MOONSTONES.firstClear[difficulty] : 0;
  const day = Math.floor(at / MOONSTONES.dayMs);
  let daily = st.banners.daily.day === day ? st.banners.daily : { day, paid: [] as DifficultyId[] };
  if (daily.paid.filter((d) => d === difficulty).length < MOONSTONES.dailyBossKills) {
    gained += MOONSTONES.dailyBoss[difficulty];
    daily = { day, paid: [...daily.paid, difficulty] };
  }
  const next = grantMoonstones({ ...st, banners: { ...st.banners, daily } }, gained);
  return { state: next, gained };
}

// ---------------------------------------------------------------- the featured picks

export function weekOf(now: number): number {
  return Math.floor(now / EXPEDITION.weekMs);
}

export function featured(now: number): { epic: string; legendary: LegendaryId } {
  const w = weekOf(now);
  return {
    epic: BANNER_EPICS[hash(w, 0xba11e7) % BANNER_EPICS.length],
    legendary: LEGENDARIES[hash(w, 0x1e6e2d) % LEGENDARIES.length].id,
  };
}

// ---------------------------------------------------------------- pulling

export type PullResult =
  | { kind: 'creature'; speciesId: string; rarity: Rarity; featured: boolean; eggId?: string; sold?: boolean }
  | { kind: 'item'; item: GearItem; featured: boolean }
  | { kind: 'rune'; rune: RuneItem };

type Weighted<K extends string> = Partial<Record<K, number>>;
function pickWeighted<K extends string>(r: RngState, w: Weighted<K>): K {
  const entries = Object.entries(w) as [K, number][];
  const total = entries.reduce((a, [, n]) => a + n, 0);
  let roll = nextFloat(r) * total;
  for (const [k, n] of entries) {
    roll -= n;
    if (roll < 0) return k;
  }
  return entries[entries.length - 1][0];
}

function rngFor(st: GameState, banner: BannerId): RngState {
  const pulls = banner === 'creature' ? st.banners.creature.pulls : st.banners.gear.pulls;
  return { rng: hash((st.createdAt % 0x7fffffff) ^ (banner === 'creature' ? 0xc4ea7 : 0x6ea4), pulls) };
}

const rank = (r: Rarity) => ({ common: 0, rare: 1, epic: 2, boss: 3 })[r];

function speciesOf(r: RngState, rarity: Rarity, exclude?: string): string {
  const pool = BANNER_SPECIES.filter((id) => blueprint(id).rarity === rarity && id !== exclude);
  return pool[nextInt(r, pool.length)];
}

type CreatureRoll = { speciesId: string; rarity: Rarity; featured: boolean };

/** One creature pull's roll, advancing pity. `minRare` forces Rare or better (the 10-pull guarantee). */
function rollCreature(st: GameState, now: number, minRare: boolean): { state: GameState; roll: CreatureRoll } {
  const r = rngFor(st, 'creature');
  const b = st.banners.creature;
  let rarity: Rarity = b.sinceEpic + 1 >= CREATURE_BANNER.pity ? 'epic' : pickWeighted(r, CREATURE_BANNER.rates);
  if (minRare && rarity === 'common') rarity = 'rare';
  const feat = featured(now).epic;
  let roll: CreatureRoll;
  let next = b;
  if (rarity === 'epic') {
    const isFeat = b.guaranteeFeatured || nextFloat(r) < CREATURE_BANNER.featuredShare;
    roll = { speciesId: isFeat ? feat : speciesOf(r, 'epic', feat), rarity, featured: isFeat };
    next = { pulls: b.pulls + 1, sinceEpic: 0, guaranteeFeatured: !isFeat };
  } else {
    roll = { speciesId: speciesOf(r, rarity), rarity, featured: false };
    next = { ...b, pulls: b.pulls + 1, sinceEpic: b.sinceEpic + 1 };
  }
  return { state: { ...st, banners: { ...st.banners, creature: next } }, roll };
}

type GearRollOut = { rarity: GearRarity; legendary?: LegendaryId; rune: boolean; featured: boolean; r: RngState };

function rollGear(st: GameState, now: number, minRare: boolean): { state: GameState; roll: GearRollOut } {
  const r = rngFor(st, 'gear');
  const b = st.banners.gear;
  let rarity: GearRarity = b.sinceLegendary + 1 >= GEAR_BANNER.pity ? 'legendary' : pickWeighted(r, GEAR_BANNER.rates);
  if (minRare && rarity === 'uncommon') rarity = 'rare';
  let legendary: LegendaryId | undefined;
  let feat = false;
  if (rarity === 'legendary') {
    const f = featured(now).legendary;
    feat = nextFloat(r) < GEAR_BANNER.featuredShare;
    const others = LEGENDARIES.filter((l) => l.id !== f);
    legendary = feat ? f : others[nextInt(r, others.length)].id;
  }
  const rune = rarity === 'uncommon' && nextFloat(r) * 100 < GEAR_BANNER.runePct;
  const next = { pulls: b.pulls + 1, sinceLegendary: rarity === 'legendary' ? 0 : b.sinceLegendary + 1 };
  return { state: { ...st, banners: { ...st.banners, gear: next } }, roll: { rarity, legendary, rune, featured: feat, r } };
}

/** Item level for banner gear: the highest level on the roster. */
export function bannerItemLevel(st: GameState): number {
  return Math.max(1, ...st.roster.map((c) => c.level));
}

export function pullCost(count: 1 | 10): number {
  return count === 10 ? PULL_COST.ten : PULL_COST.one * count;
}

/**
 * Pull once or ten times. A 10-pull costs 900 and guarantees at least one
 * Rare: if the first nine had none, the tenth is rolled at Rare or better.
 */
export function pull(st: GameState, banner: BannerId, count: 1 | 10, now: number): { state: GameState; results: PullResult[] } | string {
  const cost = pullCost(count);
  if (st.banners.moonstones < cost) return `Needs ${cost} Moonstones`;
  let next: GameState = { ...st, banners: { ...st.banners, moonstones: st.banners.moonstones - cost } };
  const results: PullResult[] = [];
  let sawRare = false;
  for (let i = 0; i < count; i++) {
    const force = count === 10 && i === 9 && !sawRare;
    if (banner === 'creature') {
      const o = rollCreature(next, now, force);
      next = o.state;
      if (rank(o.roll.rarity) >= 1) sawRare = true;
      // The pulled rarity is the egg's rarity; its hatch rarity is rolled on a side stream so pulls stay the same.
      const hatchRarity = rollHatchRarity({ rng: hash((st.createdAt % 0x7fffffff) ^ 0x4a7c4, next.banners.creature.pulls) });
      const eggRarity = o.roll.rarity === 'boss' ? 'epic' : o.roll.rarity;
      const added = addEggs(next, [{ speciesId: o.roll.speciesId, level: 1, shiny: false, from: 'banner', eggRarity, hatchRarity }], now);
      next = added.state;
      const egg = added.kept ? next.eggs[next.eggs.length - 1] : undefined;
      results.push({ kind: 'creature', ...o.roll, ...(egg ? { eggId: egg.id } : { sold: true }) });
    } else {
      const o = rollGear(next, now, force);
      next = o.state;
      if (o.roll.rarity !== 'uncommon') sawRare = true;
      if (o.roll.rune) {
        const added = addLoot(next, { items: [], runes: [rollRune(o.roll.r)] });
        next = added.state;
        if (added.runes[0]) results.push({ kind: 'rune', rune: added.runes[0] });
      } else {
        const roll = rollItem(o.roll.r, o.roll.rarity, bannerItemLevel(next), undefined, o.roll.legendary);
        const added = addLoot(next, { items: [roll], runes: [] });
        next = added.state;
        if (added.items[0]) results.push({ kind: 'item', item: added.items[0], featured: o.roll.featured });
      }
    }
  }
  return { state: next, results };
}

/** Pulls until the pity guarantee, for the UI ("Epic in 23"). */
export function pityLeft(st: GameState, banner: BannerId): number {
  return banner === 'creature' ? CREATURE_BANNER.pity - st.banners.creature.sinceEpic : GEAR_BANNER.pity - st.banners.gear.sinceLegendary;
}

// ---------------------------------------------------------------- Essence

/** A creature is a duplicate when the roster holds another of its species. */
export function isDuplicate(st: GameState, c: OwnedCreature): boolean {
  return st.roster.some((x) => x.uid !== c.uid && x.speciesId === c.speciesId);
}

export function releaseEssence(st: GameState, c: OwnedCreature): number {
  return isDuplicate(st, c) ? ESSENCE_RELEASE[blueprint(c.speciesId).rarity] : 0;
}

export function essenceAttuneCost(c: OwnedCreature): number | null {
  const seeds = attuneCost(c.attune ?? 0);
  if (seeds === null) return null;
  return ((c.attune ?? 0) + 1) * ESSENCE_ATTUNE_PER_RANK;
}

/** Attunement paid with Essence in place of Seeds. */
export function attuneWithEssence(st: GameState, uid: string): GameState | string {
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return 'No such creature';
  const cost = essenceAttuneCost(c);
  if (cost === null) return 'Fully attuned';
  if (st.banners.essence < cost) return `Needs ${cost} Essence`;
  return {
    ...st,
    banners: { ...st.banners, essence: st.banners.essence - cost },
    roster: st.roster.map((x) => (x.uid === uid ? { ...x, attune: (x.attune ?? 0) + 1 } : x)),
  };
}
