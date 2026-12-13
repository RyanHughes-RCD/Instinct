// Replay and re-sim (DESIGN.md "Replay and debugger"). Pure functions over
// battle results: timeline markers, "Why?" for faints, what a creature's
// habits did at a point, and re-simulating from a snapshot with new habits.

import type { BattleRules, CreatureInstance, Habit } from '../data/types';
import { runBattle, type BattleResult, type LogEvent } from '../sim/battle';
import type { BattleSnapshot, BattleState, CombatantState } from '../sim/state';
import { validateHabit } from './habitRules';
import type { UnlockState } from './unlocks';

/** Everything needed to run a fight again. */
export type ReplaySource = {
  title: string;
  party: CreatureInstance[];
  enemies: CreatureInstance[];
  seed: number;
  rules: BattleRules;
  /** Shorter fights (the egg preview). */
  maxTicks?: number;
  /** No habit editing (creatures you don't own). */
  readOnly?: boolean;
};

/** A played battle. For a re-sim, events before `prefixLen` are the original's. */
export type ReplayRun = {
  result: BattleResult;
  /** Party the run used (after its habit edits). */
  party: CreatureInstance[];
  /** Index of the first re-simulated event; 0 for an original run. */
  prefixLen: number;
  /** Tick the re-sim restarted from; null for an original run. */
  fromTick: number | null;
  /**
   * Which habits produced which events: from `start` on, events came from
   * `state`'s habits. One entry for an original run, one more per re-sim.
   */
  epochs: { start: number; state: BattleState }[];
};

export type MarkerKind = 'faint' | 'signal' | 'boss';
export type Marker = { index: number; tick: number; kind: MarkerKind; label: string; uid?: string };

export function playReplay(src: ReplaySource): ReplayRun {
  const result = runBattle(src.party, src.enemies, src.seed, { rules: src.rules, frames: true, maxTicks: src.maxTicks });
  return { result, party: src.party, prefixLen: 0, fromTick: null, epochs: [{ start: 0, state: result.finalState }] };
}

export function outcomeText(r: BattleResult): string {
  if (r.winner === 'player') return `Won at tick ${r.ticks}`;
  return r.timedOut ? `Lost (timeout at ${r.ticks})` : `Wiped at tick ${r.ticks}`;
}

/** The state whose names and habits describe event `index`. */
export function stateForEvent(run: ReplayRun, index: number): BattleState {
  let st = run.epochs[0].state;
  for (const e of run.epochs) if (e.start <= index) st = e.state;
  return st;
}

export function combatantName(r: BattleResult, id: string): string {
  return r.finalState.combatants.find((c) => c.id === id)?.name ?? id;
}

/** Creatures that fainted, with the event that took them down. Undead that rise again don't count. */
export function faintsOf(r: BattleResult): { uid: string; index: number; tick: number }[] {
  const out: { uid: string; index: number; tick: number }[] = [];
  const frames = r.frames;
  if (!frames) return out;
  for (let i = 0; i < r.log.length; i++) {
    const before = new Map(frames[i].units.map((u) => [u.id, u.alive]));
    for (const u of frames[i + 1].units) {
      if (!u.alive && before.get(u.id) === true) out.push({ uid: u.id, index: i, tick: r.log[i].tick });
    }
  }
  return out;
}

/** Faints (red), Signals (blue) and boss mechanics (purple) on the timeline. */
export function markersOf(r: BattleResult): Marker[] {
  const out: Marker[] = faintsOf(r).map((f) => ({
    index: f.index, tick: f.tick, kind: 'faint' as const, uid: f.uid, label: `${combatantName(r, f.uid)} fainted`,
  }));
  r.log.forEach((e, i) => {
    if (e.signalsEmitted.length) out.push({ index: i, tick: e.tick, kind: 'signal', label: `${combatantName(r, e.actorId)}: Signal ${e.signalsEmitted.join(', ')}` });
    if (e.bossMechanic) out.push({ index: i, tick: e.tick, kind: 'boss', label: `${combatantName(r, e.actorId)}: boss mechanic` });
  });
  return out.sort((a, b) => a.index - b.index);
}

/** "Why?": the last `count` actions that damaged `uid`, up to and including event `upTo`. Oldest first. */
export function whyFaint(r: BattleResult, uid: string, upTo: number, count = 3): number[] {
  const out: number[] = [];
  for (let i = Math.min(upTo, r.log.length - 1); i >= 0 && out.length < count; i--) {
    if (r.log[i].results.some((x) => x.targetId === uid && x.hpDelta < 0)) out.push(i);
  }
  return out.reverse();
}

export type HabitRow = {
  /** Index into the combatant's full habit list (Instinct first). */
  index: number;
  habit: Habit | null;
  instinct: boolean;
  /** fired: this habit chose the action; skipped: checked and false (reason given); unchecked: never reached. */
  state: 'fired' | 'skipped' | 'unchecked';
  reason: string | null;
};

export type HabitView = {
  uid: string;
  /** The creature's latest turn at or before the point, if it has acted. */
  eventIndex: number | null;
  event: LogEvent | null;
  rows: HabitRow[];
  /** True when no habit matched and the default action ran. */
  usedDefault: boolean;
};

/** What `uid`'s habits did on its latest turn at or before event `at` (-1 = the start). */
export function habitViewAt(run: ReplayRun, uid: string, at: number): HabitView {
  const r = run.result;
  let eventIndex: number | null = null;
  for (let i = Math.min(at, r.log.length - 1); i >= 0; i--) {
    if (r.log[i].actorId === uid) {
      eventIndex = i;
      break;
    }
  }
  const state = stateForEvent(run, eventIndex ?? Math.max(0, at));
  const c: CombatantState | undefined = state.combatants.find((x) => x.id === uid);
  const habits = c?.habits ?? [];
  const event = eventIndex === null ? null : r.log[eventIndex];
  const checked = new Map((event?.habitsChecked ?? []).map((x) => [x.index, x]));
  const rows: HabitRow[] = habits.map((habit, index) => {
    const ch = checked.get(index);
    const fired = event?.habitIndex === index;
    return {
      index,
      habit,
      instinct: index < (c?.instinctCount ?? 0),
      state: fired ? 'fired' : ch ? 'skipped' : 'unchecked',
      reason: ch?.reason ?? null,
    };
  });
  return { uid, eventIndex, event, rows, usedDefault: !!event && event.habitIndex === null && !event.action.startsWith('(') };
}

/** The snapshot a re-sim from event `at` restarts from: the latest one before that event's tick. */
export function snapshotFor(r: BattleResult, at: number): BattleSnapshot {
  const tick = at < 0 ? 0 : r.log[Math.min(at, r.log.length - 1)].tick;
  let best = r.snapshots[0];
  for (const s of r.snapshots) if (s.tick < tick && s.tick >= best.tick) best = s;
  return best;
}

/** Switch off habits that can't fire, exactly as a real fight would (see party.toInstances). */
export function battleReady(party: CreatureInstance[], u: UnlockState): CreatureInstance[] {
  return party.map((p) => ({
    ...p,
    habits: p.habits.map((h) => ({ ...h, enabled: h.enabled && validateHabit(p.speciesId, p.cell, h, u).length === 0 })),
  }));
}

/**
 * Re-simulate from the snapshot before event `at` of `base` with `party`'s
 * habits (same seed, same RNG state). Events before the snapshot are kept.
 */
export function resim(src: ReplaySource, base: ReplayRun, at: number, party: CreatureInstance[]): ReplayRun {
  const orig = base.result;
  const snap = snapshotFor(orig, at);
  const re = runBattle(party, src.enemies, src.seed, { rules: src.rules, startFrom: snap, frames: true, maxTicks: src.maxTicks });
  const prefixLen = orig.log.findIndex((e) => e.tick > snap.tick);
  const keep = prefixLen < 0 ? orig.log.length : prefixLen;
  const result: BattleResult = {
    ...re,
    log: [...orig.log.slice(0, keep), ...re.log],
    snapshots: [...orig.snapshots.filter((s) => s.tick < snap.tick), ...re.snapshots],
    frames: [...orig.frames!.slice(0, keep + 1), ...re.frames!.slice(1)],
  };
  const epochs = [...base.epochs.filter((e) => e.start < keep), { start: keep, state: re.finalState }];
  return { result, party, prefixLen: keep, fromTick: snap.tick, epochs };
}
