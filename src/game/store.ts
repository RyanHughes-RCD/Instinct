// In-memory game state for M2 with a tiny subscribe API. M3 adds saving.

import type { Habit } from '../data/types';
import { fitParty, placeCreature, removeCreature } from './party';
import { startingParty, startingRoster, type OwnedCreature, type PartySlot } from './roster';
import { DEFAULT_UNLOCKS, type UnlockState } from './unlocks';

export type GameState = {
  unlocks: UnlockState;
  roster: OwnedCreature[];
  party: PartySlot[];
  fightId: string;
};

export function initialState(): GameState {
  return { unlocks: { ...DEFAULT_UNLOCKS }, roster: startingRoster(), party: startingParty(), fightId: 'brute_pair' };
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

  reset(): void {
    this.set(initialState());
  }
}
