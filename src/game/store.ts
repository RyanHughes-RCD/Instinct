// Game state with a tiny subscribe API. Time is always passed in (`now`), so
// the store stays deterministic and testable; persistence.ts saves it.

import { difficulty } from '../data/expeditions';
import type { Habit } from '../data/types';
import { hash } from '../sim/rng';
import {
  catchUp, isOver, startExpedition,
  type EncounterResult, type ExpeditionParams, type ExpeditionState,
} from './expedition';
import { fitParty, placeCreature, removeCreature, toInstances } from './party';
import { startingParty, startingRoster, type OwnedCreature, type PartySlot } from './roster';
import { DEFAULT_UNLOCKS, type UnlockState } from './unlocks';

export type DifficultyName = 'novice' | 'veteran' | 'heroic' | 'mythic';

export type GameState = {
  createdAt: number;
  lastSeenAt: number;
  tamer: { rank: number; xp: number; seeds: number };
  unlocks: UnlockState;
  roster: OwnedCreature[];
  party: PartySlot[];
  bossClears: Record<string, DifficultyName[]>;
  expedition: ExpeditionState | null;
  /** Practice fight picked on the Expedition tab when no run is active. Not saved. */
  fightId: string;
};

/** What happened while the player was away (or during one tick). */
export type ProgressSummary = {
  awayMs: number;
  results: EncounterResult[];
  seeds: number;
  wins: number;
  runsCompleted: number;
  wiped: boolean;
  completed: boolean;
  capped: boolean;
  newClears: string[];
};

export function initialState(now = 0): GameState {
  return {
    createdAt: now,
    lastSeenAt: now,
    tamer: { rank: 1, xp: 0, seeds: 0 },
    unlocks: { ...DEFAULT_UNLOCKS },
    roster: startingRoster(),
    party: startingParty(),
    bossClears: {},
    expedition: null,
    fightId: 'brute_pair',
  };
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

  creature(uid: string): OwnedCreature | undefined {
    return this.state.roster.find((c) => c.uid === uid);
  }

  /** Returns an error message, or null on success. */
  place(uid: string, cell: { row: number; col: number }): string | null {
    const r = placeCreature(this.state.party, uid, cell, this.state.unlocks);
    if (r.error) return r.error;
    this.set({ ...this.state, party: r.party });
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

  setUnlocks(u: UnlockState): void {
    this.set({ ...this.state, unlocks: { ...u }, party: fitParty(this.state.party, u) });
  }

  setFight(id: string): void {
    this.set({ ...this.state, fightId: id });
  }

  reset(now: number): void {
    this.set(initialState(now));
  }

  /** Replace everything (import). */
  load(state: GameState): void {
    this.set(state);
  }

  // ---------- expeditions ----------

  /** Start a run with the current party. Returns an error message, or null. */
  startExpedition(params: ExpeditionParams, now: number): string | null {
    const st = this.state;
    const party = toInstances(st.party, st.roster, st.unlocks);
    // The run seed comes from the clock and the save, so it is stored, not re-rolled.
    const seed = hash(Math.floor(now / 1000) >>> 0, hash(st.createdAt >>> 0, st.tamer.seeds));
    const e = startExpedition(params, party, seed, now);
    if (typeof e === 'string') return e;
    this.set({ ...st, expedition: e, lastSeenAt: now });
    return null;
  }

  /** End the run now (Recall) or dismiss a finished one. Seeds are already banked. */
  recall(): void {
    if (this.state.expedition) this.set({ ...this.state, expedition: null });
  }

  /**
   * Resolve every encounter due at `now`, bank Seeds and record boss clears.
   * Returns what happened (results is empty if nothing was due).
   */
  tick(now: number): ProgressSummary {
    const st = this.state;
    const awayMs = Math.max(0, now - st.lastSeenAt);
    const empty: ProgressSummary = {
      awayMs, results: [], seeds: 0, wins: 0, runsCompleted: 0, wiped: false, completed: false, capped: false, newClears: [],
    };
    const e = st.expedition;
    if (!e || isOver(e)) {
      this.state = { ...st, lastSeenAt: now };
      return empty;
    }
    const cu = catchUp(e, now);
    if (!cu.results.length && !cu.capped) {
      this.state = { ...st, lastSeenAt: now };
      return empty;
    }
    const seeds = cu.results.reduce((n, r) => n + r.seeds, 0);
    const bossClears = { ...st.bossClears };
    const newClears: string[] = [];
    if (cu.results.some((r) => r.kind === 'boss' && r.won)) {
      const have = bossClears[e.bossId] ?? [];
      const d = e.difficulty as DifficultyName;
      if (!have.includes(d)) {
        bossClears[e.bossId] = [...have, d];
        newClears.push(`${difficulty(d).name}`);
      }
    }
    this.set({
      ...st,
      lastSeenAt: now,
      expedition: cu.state,
      tamer: { ...st.tamer, seeds: st.tamer.seeds + seeds },
      bossClears,
    });
    return {
      awayMs,
      results: cu.results,
      seeds,
      wins: cu.results.filter((r) => r.won && r.kind !== 'rest').length,
      runsCompleted: cu.state.runsCompleted - e.runsCompleted,
      wiped: cu.state.wipedOn !== undefined,
      completed: cu.state.completed,
      capped: cu.capped,
      newClears,
    };
  }
}
