// Game state with a tiny subscribe API. Time is always passed in (`now`), so
// the store stays deterministic and testable; persistence.ts saves it. The
// rules live in pure modules (advance, den, progression, onboarding); the
// store just applies them.

import type { DifficultyId } from '../data/expeditions';
import { SHOP_ITEMS } from '../data/unlocks';
import type { Cell, Habit } from '../data/types';
import { hash } from '../sim/rng';
import { advance, type ProgressSummary } from './advance';
import { initialDen, refreshUnlocks, type DenState } from './den';
import { instanceOf, partyCap, raidLock, startExpedition, type ExpeditionParams, type ExpeditionState } from './expedition';
import { newGameWith, type Onboarding } from './onboarding';
import { initialLoot, type LootState } from './loot';
import { initialBanners, type BannerState } from './banners';
import { fitParty, placeCreature, removeCreature, toInstances } from './party';
import { canEvolve, deriveUnlocks, difficultyLock, evolve, shopOpen, type BossClears, type Tamer } from './progression';
import type { OwnedCreature, PartySlot } from './roster';
import type { UnlockState } from './unlocks';
import type { Egg } from './wild';

export type { ProgressSummary } from './advance';
export type DifficultyName = DifficultyId;

export const MAX_PRESETS = 6;
export type Preset = { name: string; party: { uid: string; cell: Cell; habits: Habit[] }[] };
export type BestiaryEntry = { seen: boolean; caught: boolean };

export type GameState = {
  createdAt: number;
  lastSeenAt: number;
  tamer: Tamer;
  /** Derived from tamer, bossClears, extraUnlocks and shop (refreshUnlocks). Not saved. */
  unlocks: UnlockState;
  /** Pieces unlocked by Wild Habit extraction. */
  extraUnlocks: string[];
  /** Unlock Shop items bought. */
  shop: string[];
  roster: OwnedCreature[];
  party: PartySlot[];
  bossClears: BossClears;
  expedition: ExpeditionState | null;
  eggs: Egg[];
  den: DenState;
  bestiary: Record<string, BestiaryEntry>;
  presets: Preset[];
  onboarding: Onboarding;
  /** Unassigned gear, runes and Dust (M9). */
  loot: LootState;
  /** Moonstones, Essence and banner pity (M10). */
  banners: BannerState;
  /** Counter for new uids (creatures, eggs, trips, items). */
  nextId: number;
  /** Practice fight picked on the Expedition tab when no run is active. Not saved. */
  fightId: string;
};

/** A brand-new game: no creatures yet, waiting for the starter pick. */
export function initialState(now = 0): GameState {
  const base: GameState = {
    createdAt: now,
    lastSeenAt: now,
    tamer: { rank: 1, xp: 0, seeds: 0 },
    unlocks: { stage: 1, partySize: 2, gridCols: 3 },
    extraUnlocks: [],
    shop: [],
    roster: [],
    party: [],
    bossClears: {},
    expedition: null,
    eggs: [],
    den: initialDen(now),
    bestiary: {},
    presets: [],
    onboarding: { starter: null, tutorialDone: false, tips: [] },
    loot: initialLoot(),
    banners: initialBanners(),
    nextId: 1,
    fightId: 'brute_pair',
  };
  return refreshUnlocks(base);
}

type Listener = (s: GameState) => void;

export class Store {
  state: GameState;
  private listeners = new Set<Listener>();

  constructor(state: GameState = initialState()) {
    this.state = state;
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private set(next: GameState): void {
    this.state = next;
    for (const fn of this.listeners) fn(next);
  }

  /** Apply a pure rule that returns a new state or an error message. Returns the error, or null. */
  apply(fn: (s: GameState) => GameState | string): string | null {
    const r = fn(this.state);
    if (typeof r === 'string') return r;
    this.set(r);
    return null;
  }

  creature(uid: string): OwnedCreature | undefined {
    return this.state.roster.find((c) => c.uid === uid);
  }

  // ---------- party ----------

  /** Returns an error message, or null on success. */
  place(uid: string, cell: { row: number; col: number }): string | null {
    const st = this.state;
    if (st.den.trips.some((t) => t.uids.includes(uid))) return 'It’s out scouting';
    const r = placeCreature(st.party, uid, cell, st.unlocks);
    if (r.error) return r.error;
    // Joining the party takes a creature off its Den station.
    const roster = st.roster.map((c) => {
      if (c.uid !== uid || !c.station) return c;
      const { station: _s, ...rest } = c;
      return rest;
    });
    this.set({ ...st, party: r.party, roster });
    return null;
  }

  bench(uid: string): void {
    this.set({ ...this.state, party: removeCreature(this.state.party, uid) });
  }

  setHabits(uid: string, habits: Habit[]): void {
    this.set({
      ...this.state,
      roster: this.state.roster.map((c) => (c.uid === uid ? { ...c, habits: habits.map((h) => ({ ...h })) } : c)),
    });
  }

  evolve(uid: string): string | null {
    const c = this.creature(uid);
    if (!c || !canEvolve(c)) return 'It can’t evolve yet';
    this.set({ ...this.state, roster: this.state.roster.map((x) => (x.uid === uid ? evolve(x) : x)) });
    return null;
  }

  // ---------- presets ----------

  savePreset(name: string, replaceIndex?: number): string | null {
    const st = this.state;
    if (!st.party.length) return 'Place at least one creature first';
    const preset: Preset = {
      name: name.trim() || `Preset ${st.presets.length + 1}`,
      party: st.party.map((p) => ({ uid: p.uid, cell: { ...p.cell }, habits: (this.creature(p.uid)?.habits ?? []).map((h) => ({ ...h })) })),
    };
    if (replaceIndex !== undefined && st.presets[replaceIndex]) {
      this.set({ ...st, presets: st.presets.map((p, i) => (i === replaceIndex ? preset : p)) });
      return null;
    }
    if (st.presets.length >= MAX_PRESETS) return `You can keep ${MAX_PRESETS} presets; overwrite or delete one`;
    this.set({ ...st, presets: [...st.presets, preset] });
    return null;
  }

  /** Load a preset: its layout and each creature's habit snapshot. Missing or scouting creatures are skipped. */
  loadPreset(index: number): string | null {
    const st = this.state;
    const p = st.presets[index];
    if (!p) return 'No such preset';
    const usable = p.party.filter((s) => st.roster.some((c) => c.uid === s.uid) && !st.den.trips.some((t) => t.uids.includes(s.uid)));
    const party = fitParty(usable.map((s) => ({ uid: s.uid, cell: { ...s.cell } })), st.unlocks);
    const habits = new Map(usable.map((s) => [s.uid, s.habits]));
    const inParty = new Set(party.map((s) => s.uid));
    const roster = st.roster.map((c) => {
      if (!inParty.has(c.uid)) return c;
      const { station: _s, ...rest } = c;
      return { ...rest, habits: (habits.get(c.uid) ?? c.habits).map((h) => ({ ...h })) };
    });
    this.set({ ...st, party, roster });
    return party.length < p.party.length ? `Loaded ${party.length} of ${p.party.length}: some creatures are gone, away or don’t fit` : null;
  }

  deletePreset(index: number): void {
    this.set({ ...this.state, presets: this.state.presets.filter((_, i) => i !== index) });
  }

  // ---------- shop ----------

  buyShop(id: string): string | null {
    return this.apply((st) => {
      const item = SHOP_ITEMS.find((i) => i.id === id);
      if (!item) return 'No such item';
      if (!shopOpen(st.tamer.rank)) return 'The Unlock Shop opens at tamer rank 2';
      if (st.shop.includes(id)) return 'Already bought';
      if (st.tamer.seeds < item.cost) return `Needs ${item.cost} Seeds`;
      return refreshUnlocks({ ...st, shop: [...st.shop, id], tamer: { ...st.tamer, seeds: st.tamer.seeds - item.cost } });
    });
  }

  // ---------- onboarding ----------

  pickStarter(speciesId: string, now: number): string | null {
    if (this.state.onboarding.starter) return 'Starter already picked';
    return this.apply((st) => newGameWith(st, speciesId, now));
  }

  dismissTip(id: string): void {
    const o = this.state.onboarding;
    if (o.tips.includes(id)) return;
    this.set({ ...this.state, onboarding: { ...o, tips: [...o.tips, id] } });
  }

  // ---------- whole-state ----------

  reset(now: number): void {
    this.set(initialState(now));
  }

  /** Replace everything (import, dev tools). */
  load(state: GameState): void {
    this.set(refreshUnlocks({ ...state, party: fitParty(state.party, deriveUnlocks(state)) }));
  }

  setFight(id: string): void {
    this.set({ ...this.state, fightId: id });
  }

  // ---------- expeditions ----------

  /** Start a run with the current party. Returns an error message, or null. */
  startExpedition(params: ExpeditionParams, now: number): string | null {
    const st0 = this.state;
    const lock = difficultyLock(st0.tamer.rank, params.difficulty);
    if (lock) return lock;
    // Bring everything up to date first, so the run starts from a settled state.
    const st = advance(st0, now).state;
    const raid = raidLock(instanceOf(params), params.difficulty, st.bossClears);
    if (raid) return raid;
    const cap = Math.min(partyCap(params), st.unlocks.partySize);
    if (st.party.length > cap) return `This expedition allows ${cap} creature${cap > 1 ? 's' : ''}; your party has ${st.party.length}`;
    const party = toInstances(st.party, st.roster, st.unlocks);
    // The run seed comes from the clock and the save, so it is stored, not re-rolled.
    const seed = hash(Math.floor(now / 1000) >>> 0, hash(st.createdAt >>> 0, st.tamer.seeds));
    const tutorial = !st.onboarding.tutorialDone && params.difficulty === 'novice' && !params.duo && instanceOf(params).kind === 'dungeon';
    const e = startExpedition(params, party, seed, now, tutorial);
    if (typeof e === 'string') return e;
    this.set({ ...st, expedition: e, lastSeenAt: now });
    return null;
  }

  /** End the run now (Recall) or dismiss a finished one. Rewards are already banked. */
  recall(now: number): void {
    const st = advance(this.state, now).state;
    this.set({ ...st, expedition: null });
  }

  /**
   * Move the game to `now`: encounters, hatches, scouting and the Bond Hearth.
   * Returns what happened.
   */
  tick(now: number): ProgressSummary {
    const { state, summary } = advance(this.state, now);
    const changed = summary.results.length || summary.hatched.length || summary.scouts.length || summary.capped || state.den.hearthSince !== this.state.den.hearthSince;
    if (changed) this.set(state);
    else this.state = state;
    return summary;
  }
}
