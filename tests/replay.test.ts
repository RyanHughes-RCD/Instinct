import { describe, expect, it } from 'vitest';
import { BEHEMOTH_SEED, behemothScenario } from '../src/data/scenarios';
import type { CreatureInstance, Habit } from '../src/data/types';
import { catchUp, expeditionReplay, startExpedition, type ExpeditionState } from '../src/game/expedition';
import {
  battleReady, faintsOf, habitViewAt, markersOf, outcomeText, playReplay, resim, snapshotFor, stateForEvent, whyFaint,
  type ReplaySource,
} from '../src/game/replay';
import { DEFAULT_UNLOCKS } from '../src/game/unlocks';
import { h } from './helpers';

const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);
const lv12 = (uid: string, speciesId: string, row: number, col: number, habits: Habit[] = []): CreatureInstance =>
  ({ uid, speciesId, level: 12, cell: { row, col }, habits });
const swap = h('sunder_at_least', 'boss', 'taunt', 3);
const heal = [h('ally_hp_below', 'lowest_hp_ally', 'mend', 70)];

function behemoth(withSwap: boolean): ReplaySource {
  const sc = behemothScenario(withSwap);
  return { title: 'Behemoth', party: sc.player, enemies: sc.enemy, seed: BEHEMOTH_SEED, rules: {} };
}

describe('replay basics', () => {
  it('keeps a snapshot every 25 ticks', () => {
    const r = playReplay(behemoth(false)).result;
    expect(r.snapshots.map((s) => s.tick)).toEqual(Array.from({ length: r.snapshots.length }, (_, i) => i * 25));
    expect(r.snapshots.length).toBeGreaterThan(5);
  });

  it('marks faints, and "Why?" lists the last 3 hits on the creature', () => {
    const r = playReplay(behemoth(false)).result;
    expect(r.winner).toBe('enemy');
    const faints = faintsOf(r);
    expect(faints.length).toBeGreaterThanOrEqual(3);
    expect(markersOf(r).filter((m) => m.kind === 'faint')).toHaveLength(faints.length);
    for (const f of faints) {
      const why = whyFaint(r, f.uid, f.index);
      expect(why.length).toBeGreaterThan(0);
      expect(why.length).toBeLessThanOrEqual(3);
      expect(why.at(-1)).toBeLessThanOrEqual(f.index);
      for (const i of why) expect(r.log[i].results.some((x) => x.targetId === f.uid && x.hpDelta < 0)).toBe(true);
      // Sorted oldest first.
      expect([...why].sort((a, b) => a - b)).toEqual(why);
    }
  });

  it('boss mechanics show up on the timeline', () => {
    const src: ReplaySource = {
      title: 't', seed: 5, rules: {},
      party: [lv12('a', 'cragling', 0, 1), lv12('s', 'sporeling', 2, 1, heal)],
      enemies: [{ ...lv12('b', 'broodmother', 0, 0), level: 8 }],
    };
    const r = playReplay(src).result;
    const boss = markersOf(r).filter((m) => m.kind === 'boss');
    expect(boss.length).toBeGreaterThan(0);
    expect(boss.every((m) => r.log[m.index].actorId === 'b')).toBe(true);
  });

  it('Undead that rise again are not faints until they stay down', () => {
    const src: ReplaySource = { title: 't', party: [lv12('a', 'cragling', 0, 1)], enemies: [{ ...lv12('r', 'bone_rat', 0, 1), level: 4 }], seed: 11, rules: {} };
    const r = playReplay(src).result;
    const rat = faintsOf(r).filter((f) => f.uid === 'r');
    expect(rat).toHaveLength(1);
    expect(r.log.slice(0, rat[0].index).some((e) => e.notes.some((n) => n.includes('rose again')))).toBe(true);
  });

  it('shows the habit that fired and why earlier ones were skipped', () => {
    const run = playReplay(behemoth(true));
    const r = run.result;
    const turn = r.log.findIndex((e) => e.actorId === 'p-cragling' && e.action === 'taunt');
    expect(turn).toBeGreaterThan(0);
    const hv = habitViewAt(run, 'p-cragling', turn + 1);
    expect(hv.eventIndex).toBe(turn);
    const fired = hv.rows.filter((x) => x.state === 'fired');
    expect(fired).toHaveLength(1);
    expect(fired[0].habit?.action).toBe('taunt');
    for (const row of hv.rows.filter((x) => x.state === 'skipped')) expect(row.reason).toMatch(/false/);
    // Before its first turn it has no event.
    const first = r.log.findIndex((e) => e.actorId === 'p-cragling');
    expect(habitViewAt(run, 'p-cragling', first - 1).event).toBeNull();
  });
});

describe('re-sim', () => {
  it('re-simming with the same habits from any point reproduces the original exactly', () => {
    const src = behemoth(true);
    const run = playReplay(src);
    const r = run.result;
    for (const at of [-1, 0, 7, Math.floor(r.log.length / 2), r.log.length - 1]) {
      const again = resim(src, run, at, src.party);
      expect(again.result.log.map((e) => e.stateHash)).toEqual(r.log.map((e) => e.stateHash));
      expect(again.result.frames).toEqual(r.frames);
      expect(again.result.winner).toBe(r.winner);
      expect(again.result.ticks).toBe(r.ticks);
    }
  });

  it('restarts from the latest snapshot before the point and keeps the events before it', () => {
    const src = behemoth(false);
    const run = playReplay(src);
    const r = run.result;
    const at = r.log.findIndex((e) => e.tick >= 120);
    const snap = snapshotFor(r, at);
    expect(snap.tick % 25).toBe(0);
    expect(snap.tick).toBeLessThan(r.log[at].tick);
    expect(snap.tick).toBeGreaterThanOrEqual(r.log[at].tick - 25);
    const fixed = src.party.map((p) => ({ ...p, habits: [swap, ...p.habits] }));
    const re = resim(src, run, at, fixed);
    expect(re.fromTick).toBe(snap.tick);
    expect(re.result.log.slice(0, re.prefixLen)).toEqual(r.log.slice(0, re.prefixLen));
    expect(re.result.log[re.prefixLen].tick).toBeGreaterThan(snap.tick);
    expect(re.result.frames!.length).toBe(re.result.log.length + 1);
    // Events before the snapshot are described with the habits that made them.
    expect(stateForEvent(re, 0)).toBe(run.result.finalState);
    expect(stateForEvent(re, re.prefixLen)).toBe(re.result.finalState);
  });

  it('the Behemoth tank swap, added in the replay, turns the M1 wipe into a win', () => {
    const src = behemoth(false);
    const run = playReplay(src);
    expect(outcomeText(run.result)).toMatch(/Wiped|Lost/);
    const fixed = behemoth(true).party;
    const re = resim(src, run, -1, fixed);
    expect(re.result.winner).toBe('player');
    expect(outcomeText(re.result)).toMatch(/^Won at tick \d+$/);
  });

  it('a re-sim of a re-sim keeps each part labelled with its own habits', () => {
    const src = behemoth(false);
    const run = playReplay(src);
    const a = resim(src, run, 40, src.party.map((p) => ({ ...p, habits: [...p.habits] })));
    const b = resim(src, a, a.result.log.length - 5, behemoth(true).party);
    expect(b.epochs.length).toBeGreaterThanOrEqual(2);
    expect(stateForEvent(b, b.result.log.length - 1)).toBe(b.result.finalState);
  });

  it('battleReady switches off habits that cannot fire, like a real fight', () => {
    const party = [lv12('a', 'cragling', 2, 1, [h('always', 'nearest_enemy', 'rock_slam')])];
    expect(battleReady(party, DEFAULT_UNLOCKS)[0].habits[0].enabled).toBe(false);
    expect(battleReady([{ ...party[0], cell: { row: 0, col: 1 } }], DEFAULT_UNLOCKS)[0].habits[0].enabled).toBe(true);
  });
});

describe('M4 acceptance: find and fix a wipe without leaving the replay', () => {
  it('Veteran Behemoth wipe → read the faint → add the tank swap → re-sim wins', () => {
    // M8: level 13 and Mend at 60%, so the healer still has SP when the boss arrives (see expedition.test.ts).
    const noSwap = [
      lv12('a', 'cragling', 0, 1),
      lv12('b', 'bramblehorn', 0, 0, [h('always', 'nearest_enemy', 'horn_jab')]),
      lv12('s', 'sporeling', 2, 1, [h('ally_hp_below', 'lowest_hp_ally', 'mend', 60)]),
    ].map((p) => ({ ...p, level: 13 }));
    let checked = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const e0 = startExpedition({ type: 'brutes', difficulty: 'veteran', duo: false, autoRepeat: false }, noSwap, seed, T0) as ExpeditionState;
      const e = catchUp(e0, T0 + 9 * 90_000).state;
      expect(e.wipedOn).toBe(8); // every seed wipes on the boss without the swap
      const src = expeditionReplay(e, 'wipe')!;
      expect(src.enemies[0].speciesId).toBe('ironhide_behemoth');
      // A two-tank swap needs both tanks: skip seeds where one fainted earlier in the run.
      if (src.party.length < 3) continue;
      checked++;
      const run = playReplay(src);
      expect(run.result.winner).toBe('enemy');
      // The first player faint, and "Why?" shows the Behemoth's Crushing Blows (Sunder stacking on one tank).
      const f = faintsOf(run.result).find((x) => src.party.some((p) => p.uid === x.uid))!;
      const why = whyFaint(run.result, f.uid, f.index);
      expect(why.some((i) => run.result.log[i].action === 'crushing_blow')).toBe(true);
      // Fix: both tanks get "Another ally has 3+ Sunder → The boss → Taunt". Re-sim from the start of the fight.
      const fixed = battleReady(src.party.map((p) => (p.speciesId === 'sporeling' ? p : { ...p, habits: [swap, ...p.habits] })), DEFAULT_UNLOCKS);
      expect(resim(src, run, -1, fixed).result.winner).toBe('player');
    }
    expect(checked).toBeGreaterThanOrEqual(5);
  });
});
