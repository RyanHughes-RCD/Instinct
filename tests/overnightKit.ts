// The overnight check: a pair the way the coach sets it up (Cragling in Front
// with Guard, the starter behind it), sent on Novice Brutes Duo with
// auto-repeat, then left alone. Used by overnight.test.ts and
// scripts/overnight.ts (`npm run overnight`).
import type { DifficultyId } from '../src/data/expeditions';
import { GUARD_HABIT } from '../src/data/onboarding';
import { moveDef } from '../src/data/moves';
import { blueprint } from '../src/data/registry';
import type { ProgressSummary } from '../src/game/advance';
import { Store, initialState } from '../src/game/store';

export type OvernightOptions = { starter?: string; level?: number; hours?: number; start?: number; difficulty?: DifficultyId; duo?: boolean };

export function overnight(o: OvernightOptions = {}): { store: Store; summary: ProgressSummary } {
  const t0 = o.start ?? 0;
  const store = new Store(initialState(t0));
  store.pickStarter(o.starter ?? 'emberwyrm', t0);
  const level = o.level ?? 6;
  store.load({ ...store.state, onboarding: { ...store.state.onboarding, tutorialDone: true }, tamer: { ...store.state.tamer, rank: o.difficulty && o.difficulty !== 'novice' ? 3 : 1, xp: o.difficulty && o.difficulty !== 'novice' ? 300 : 0 }, roster: store.state.roster.map((c) => ({ ...c, level })) });
  const crag = store.state.roster.find((c) => c.speciesId === 'cragling')!;
  const starter = store.state.roster.find((c) => c.uid !== crag.uid)!;
  store.setHabits(crag.uid, [{ ...GUARD_HABIT }, ...crag.habits]);
  store.place(starter.uid, { row: 2, col: 0 });
  store.place(crag.uid, { row: 0, col: 1 });
  // Melee starters stand in the middle row, as the coach suggests.
  const melee = blueprint(starter.speciesId).moves.every((m) => moveDef(m)?.range !== 'ranged');
  store.place(starter.uid, { row: melee ? 1 : 2, col: 1 });
  const err = store.startExpedition({ type: 'brutes', difficulty: o.difficulty ?? 'novice', duo: o.duo ?? true, autoRepeat: true }, t0 + 1);
  if (err) throw new Error(err);
  const summary = store.tick(t0 + 1 + (o.hours ?? 7) * 3_600_000);
  return { store, summary };
}

/** A one-line view of an away summary. */
export function describeAway(store: Store, s: ProgressSummary): string {
  const e = store.state.expedition!;
  const len = 9;
  const top = Math.max(0, ...s.results.map((r) => r.enemyLevel ?? 0));
  return [
    `${(s.results.length * 1.5 / 60).toFixed(1)} h of rooms: ${s.results.length} (${s.wins} won, ${s.results.filter((r) => r.kind === 'rest').length} rests)`,
    e.wipedOn !== undefined ? `wiped on lap ${Math.floor(e.wipedOn / len) + 1}` : `still climbing (lap ${Math.floor(e.resolved / len) + 1})`,
    `rank ${s.rank}`,
    `+${s.seeds} Seeds`,
    `top enemy lv ${top}`,
    store.state.roster.slice(0, 2).map((c) => `${c.speciesId} ${c.level}`).join(', '),
  ].join(' · ');
}
