// A simple bot that plays a fresh save the way a casual player might: it
// checks in now and then, fixes the tutorial fight the way the coach says,
// hatches eggs, puts its best creatures in the party, keeps the rest
// training, and moves up to Veteran once its creatures are strong enough.
// Used by progression.test.ts and scripts/progression.ts to tune the curve.

import { HATCH_COST } from '../src/data/den';
import type { DifficultyId, EnemyTypeId } from '../src/data/expeditions';
import { GUARD_HABIT } from '../src/data/onboarding';
import { moveDef } from '../src/data/moves';
import { blueprint } from '../src/data/registry';
import type { Habit } from '../src/data/types';
import type { Egg } from '../src/game/wild';
import { assignStation, startScout, upgradeStation, hatchingNow, stationMembers, stationSlots, startHatch } from '../src/game/den';
import { isOver } from '../src/game/expedition';
import { canEvolve, slotInfo } from '../src/game/progression';
import { defaultHabits, type OwnedCreature } from '../src/game/roster';
import { Store, initialState } from '../src/game/store';

export type BotLog = { t: number; text: string };
export type BotResult = {
  store: Store;
  log: BotLog[];
  /** Minutes until party size 3, or null. */
  party3At: number | null;
  ownedAtParty3: number | null;
};

export type BotOptions = {
  starter?: string;
  start?: number;
  minutes?: number;
  /** Check-in pattern: active stretches (check every `activeEvery` min) alternate with idle stretches (no checks). */
  activeMin?: number;
  idleMin?: number;
  activeEvery?: number;
  veteranLevel?: number;
  types?: EnemyTypeId[];
  /** Called after each check-in (the economy script records Moonstones with it). */
  onCheck?: (minute: number, store: Store) => void;
};

const MIN = 60_000;

function habitsFor(store: Store, c: OwnedCreature, front: boolean): Habit[] {
  const st = store.state;
  const sp = blueprint(c.speciesId);
  const slots = slotInfo(c).slots - (c.wildHabit ? 1 : 0);
  const out: Habit[] = [];
  const moves = sp.moves.map((m) => moveDef(m)!).filter((m) => m.stage <= st.unlocks.stage || st.unlocks.extra?.includes(m.id));
  if (sp.role === 'tank' && front) out.push({ ...GUARD_HABIT });
  const heal = moves.find((m) => m.effects.some((e) => e.type === 'heal'));
  if (heal && st.unlocks.stage >= 2) out.push({ condition: 'ally_hp_below', param: 60, target: 'lowest_hp_ally', action: heal.id, enabled: true });
  const attack = moves.filter((m) => m.side === 'enemy' && m.power > 0 && !m.chargeTurns && (front || m.range === 'ranged'))
    .sort((a, b) => b.power - a.power)[0];
  if (attack) out.push({ condition: 'always', target: 'nearest_enemy', action: attack.id, enabled: true });
  if (!out.length) out.push(...defaultHabits(sp, st.unlocks.stage));
  return out.slice(0, Math.max(1, slots));
}

/** Pick the strongest creatures: a tank in Front, the rest behind it (melee ones in the middle row). */
function arrangeParty(store: Store): void {
  const st = store.state;
  const busy = new Set(st.den.trips.flatMap((t) => t.uids));
  const pool = st.roster.filter((c) => !busy.has(c.uid)).sort((a, b) => b.level - a.level || (a.uid < b.uid ? -1 : 1));
  const tank = pool.find((c) => blueprint(c.speciesId).role === 'tank');
  const picks = (tank ? [tank, ...pool.filter((c) => c !== tank)] : pool).slice(0, st.unlocks.partySize);
  for (const p of st.party) store.bench(p.uid);
  picks.forEach((c, i) => {
    const sp = blueprint(c.speciesId);
    const melee = sp.moves.every((m) => moveDef(m)?.range !== 'ranged');
    const isFront = i === 0;
    const cell = isFront ? { row: 0, col: 1 } : { row: melee ? 1 : 2, col: i === 1 ? 1 : 0 };
    store.place(c.uid, cell);
    store.setHabits(c.uid, habitsFor(store, c, isFront || cell.row === 1));
  });
}

export function runBot(opts: BotOptions = {}): BotResult {
  const t0 = opts.start ?? Date.UTC(2026, 0, 5, 18, 0, 0);
  const minutes = opts.minutes ?? 120;
  const activeMin = opts.activeMin ?? 20;
  const idleMin = opts.idleMin ?? 20;
  const every = opts.activeEvery ?? 1.5;
  const vetLevel = opts.veteranLevel ?? 10;
  const types = opts.types ?? ['brutes', 'swarm', 'arcanists', 'undead'];
  const store = new Store(initialState(t0));
  const log: BotLog[] = [];
  const say = (t: number, text: string) => log.push({ t: Math.round((t - t0) / MIN), text });
  let party3At: number | null = null;
  let ownedAtParty3: number | null = null;
  let tutorialFixed = false;
  let typeIx = 0;
  let wipesHere = 0;

  store.pickStarter(opts.starter ?? 'emberwyrm', t0);
  // The checks: every `every` minutes while active, none while idle.
  const checks: number[] = [];
  for (let m = 0; m <= minutes; m += every) {
    const inCycle = m % (activeMin + idleMin);
    if (inCycle < activeMin || Math.abs(inCycle - (activeMin + idleMin)) < 1e-9) checks.push(m);
  }
  for (const m of checks) {
    const now = t0 + Math.round(m * MIN);
    const sum = store.tick(now);
    for (const c of sum.newClears) say(now, `first ${c} clear`);
    if (sum.ranksGained) say(now, `rank ${sum.rank}`);
    for (const h of sum.hatched) say(now, `hatched ${h.name}`);
    for (const sc of sum.scouts) say(now, `scouts back: ${sc.seeds} Seeds, ${sc.eggs.length} eggs`);
    if (sum.eggsFound) say(now, `found ${sum.eggsFound} eggs`);
    let st = store.state;

    // Evolve whoever can.
    for (const c of st.roster) if (canEvolve(c)) store.evolve(c.uid);

    // Buy Hatchery slots when there are eggs waiting.
    if (st.eggs.length > hatchingNow(st).length + 3 && st.tamer.seeds > 600) store.apply((s) => upgradeStation(s, 'hatchery'));
    st = store.state;
    // Hatch eggs (rarest egg first, as the player sees it), while Seeds allow.
    const seen = (e: Egg) => e.eggRarity ?? blueprint(e.speciesId).rarity;
    const eggs = [...st.eggs].filter((e) => e.hatchAt === undefined)
      .sort((a, b) => ['epic', 'rare', 'common'].indexOf(seen(a)) - ['epic', 'rare', 'common'].indexOf(seen(b)));
    for (const egg of eggs) {
      st = store.state;
      if (st.tamer.seeds < HATCH_COST || hatchingNow(st).length >= stationSlots(st, 'hatchery')) break;
      if (st.roster.length + hatchingNow(st).length >= st.den.capacity) break;
      store.apply((s) => startHatch(s, egg.id, now));
    }

    // Send idle benched creatures scouting for an hour.
    const idle = store.state.roster.filter((c) => !store.state.party.some((p) => p.uid === c.uid) && !store.state.den.trips.some((t) => t.uids.includes(c.uid)))
      .sort((a, b) => a.level - b.level);
    while (idle.length >= 2 && store.state.den.trips.length < stationSlots(store.state, 'scouting')) {
      const pair = idle.splice(0, 2).map((c) => c.uid);
      if (store.apply((s) => startScout(s, pair, 1, now))) break;
    }
    // The run.
    st = store.state;
    const e = st.expedition;
    const avg = st.party.length ? Math.min(...st.party.map((p) => store.creature(p.uid)!.level)) : 0;
    const wantVet = st.tamer.rank >= 2 && (avg >= vetLevel || st.unlocks.partySize >= 3);
    const diff: DifficultyId = wantVet ? 'veteran' : 'novice';
    let start = !e;
    if (e && isOver(e)) {
      if (e.wipedOn !== undefined) {
        say(now, `wiped on ${e.wipedOn % 9 + 1}/9 (run ${Math.floor(e.wipedOn / 9) + 1}, ${e.difficulty} ${e.type})`);
        if (e.tutorial && !tutorialFixed) {
          // Do what the coach tip says.
          store.place('c2', { row: 0, col: 1 });
          const melee = blueprint(store.creature('c1')!.speciesId).moves.every((m) => moveDef(m)?.range !== 'ranged');
          store.place('c1', { row: melee ? 1 : 2, col: 1 });
          store.setHabits('c2', [{ ...GUARD_HABIT }]);
          tutorialFixed = true;
          say(now, 'fixed the tutorial fight');
        } else {
          // Retry a boss you nearly beat; switch type if the run falls apart earlier.
          // A climb that cleared its first lap and wiped later just ran its course.
          if (e.wipedOn % 9 !== 8 && e.runsCompleted === 0) wipesHere++;
          if (wipesHere >= 2) {
            typeIx = (typeIx + 1) % types.length;
            wipesHere = 0;
          }
        }
      }
      store.recall(now);
      start = true;
    } else if (e && e.difficulty !== diff && st.onboarding.tutorialDone) {
      wipesHere = 0;
      store.recall(now);
      start = true;
    }
    if (start) {
      if (store.state.onboarding.tutorialDone) arrangeParty(store);
      st = store.state;
      // Benched creatures train.
      for (const c of st.roster) {
        if (st.party.some((p) => p.uid === c.uid) || c.station) continue;
        if (stationMembers(store.state, 'training').length >= stationSlots(store.state, 'training')) break;
        store.apply((s) => assignStation(s, c.uid, 'training', now));
      }
      const duo = diff !== 'novice' && store.state.unlocks.partySize <= 2;
      const err = store.startExpedition({ type: types[typeIx], difficulty: diff, duo, autoRepeat: true }, now);
      if (err) say(now, `start failed: ${err}`);
      else say(now, `start ${diff} ${types[typeIx]} with ${store.state.party.map((p) => `${store.creature(p.uid)!.speciesId}${store.creature(p.uid)!.level}`).join(', ')}`);
    }
    if (party3At === null && store.state.unlocks.partySize >= 3) {
      party3At = m;
      ownedAtParty3 = store.state.roster.length;
      say(now, `party size 3 with ${ownedAtParty3} creatures, ${store.state.eggs.length} eggs (${hatchingNow(store.state).length} hatching), ${store.state.tamer.seeds} Seeds`);
    }
    opts.onCheck?.(m, store);
  }
  return { store, log, party3At, ownedAtParty3 };
}
