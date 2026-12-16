import { describe, expect, it } from 'vitest';
import { HATCH_COST, HATCH_MS } from '../src/data/den';
import { EVOLVE_LEVEL } from '../src/data/evolutions';
import { GUARD_HABIT, STARTERS, TUTORIAL_FIGHTS } from '../src/data/onboarding';
import { BOND_XP, RANK_XP, xpToNext } from '../src/data/progression';
import { HATCH_RARITY_SHARE } from '../src/data/wild';
import { advance } from '../src/game/advance';
import {
  addEggs, assignStation, extractWildHabit, finishScouts, release, scoutReward, startHatch, startScout, trainLevel,
} from '../src/game/den';
import { devClear, devRankUp, sandboxState } from '../src/game/dev';
import { planEncounter } from '../src/game/expedition';
import { currentTip, tutorialEnemies } from '../src/game/onboarding';
import {
  addBondXp, addCreatureXp, canEvolve, deriveUnlocks, difficultyLock, evolve, partySizeFor, rankFor, slotInfo, stageFor, toInstance,
} from '../src/game/progression';
import { newCreature } from '../src/game/roster';
import { Store, initialState, type GameState } from '../src/game/store';
import { previewSource, rollWild } from '../src/game/wild';
import { makeCombatant } from '../src/sim/state';
import { runBot } from './progressionBot';

const T0 = Date.UTC(2026, 0, 5, 18, 0, 0);
const MIN = 60_000;
const ok = (r: GameState | string): GameState => {
  if (typeof r === 'string') throw new Error(r);
  return r;
};

describe('tamer rank and the Unlock track', () => {
  it('rank follows XP', () => {
    expect(rankFor(0)).toBe(1);
    expect(rankFor(RANK_XP[1])).toBe(2);
    expect(rankFor(RANK_XP[9] + 99999)).toBe(10);
  });

  it('stages arrive in order: a rank can’t skip a missing boss clear', () => {
    const tamer = { rank: 6, xp: 0, seeds: 0 };
    expect(stageFor({ tamer, bossClears: {} })).toBe(1);
    expect(stageFor({ tamer, bossClears: { a: ['novice'] } })).toBe(2);
    expect(stageFor({ tamer, bossClears: { a: ['novice', 'veteran'] } })).toBe(6);
    expect(stageFor({ tamer, bossClears: { a: ['novice', 'veteran', 'heroic'] } })).toBe(7);
  });

  it('party size needs both the rank and the first clear', () => {
    expect(partySizeFor({ tamer: { rank: 2, xp: 0, seeds: 0 }, bossClears: { a: ['veteran'] } })).toBe(2);
    expect(partySizeFor({ tamer: { rank: 3, xp: 0, seeds: 0 }, bossClears: {} })).toBe(2);
    expect(partySizeFor({ tamer: { rank: 3, xp: 0, seeds: 0 }, bossClears: { a: ['veteran'] } })).toBe(3);
  });

  it('difficulties lock by rank', () => {
    expect(difficultyLock(1, 'novice')).toBeNull();
    expect(difficultyLock(1, 'veteran')).toMatch(/rank 2/);
  });

  it('shop items and extracted pieces unlock single ids', () => {
    const u = deriveUnlocks({ tamer: { rank: 2, xp: 0, seeds: 0 }, bossClears: {}, extraUnlocks: ['taunt'], shop: ['early_enemy_hp', 'fine_thresholds'] });
    expect(u.extra).toEqual(['enemy_hp_below', 'taunt']);
    expect(u.fineParams).toBe(true);
  });

  it('the Unlock Shop sells once, for Seeds, from rank 2', () => {
    const store = new Store({ ...initialState(T0), tamer: { rank: 1, xp: 0, seeds: 1000 } });
    expect(store.buyShop('early_last_attacker')).toMatch(/rank 2/);
    store.load(devRankUp(store.state));
    expect(store.buyShop('early_last_attacker')).toBeNull();
    expect(store.state.tamer.seeds).toBe(800);
    expect(store.state.unlocks.extra).toContain('last_attacker');
    expect(store.buyShop('early_last_attacker')).toMatch(/Already/);
  });
});

describe('creatures: XP, Bond, evolution', () => {
  it('levels up across several levels and caps at 30', () => {
    const c = newCreature('x', 'cragling', 1, 0, []);
    const { creature, levels } = addCreatureXp(c, xpToNext(1) + xpToNext(2) + 1);
    expect(levels).toBe(2);
    expect(creature.xp).toBe(1);
    expect(addCreatureXp(c, 1e9).creature.level).toBe(30);
  });

  it('Bond XP raises Bond and habit slots, up to the species cap', () => {
    const c = newCreature('x', 'mantiss', 5, 0, []);
    expect(slotInfo(c).slots).toBe(2);
    const b = addBondXp(c, BOND_XP[2]).creature;
    expect(b.bond).toBe(2);
    expect(slotInfo(b).slots).toBe(4);
    expect(slotInfo(addBondXp(c, 999).creature).slots).toBe(5);
  });

  it('evolves at level 15: stats ×1.2 and one trait change', () => {
    const c = newCreature('x', 'cragling', EVOLVE_LEVEL - 1, 0, []);
    expect(canEvolve(c)).toBe(false);
    const ready = { ...c, level: EVOLVE_LEVEL };
    expect(canEvolve(ready)).toBe(true);
    const ev = evolve(ready);
    const cell = { row: 0, col: 0 } as const;
    const before = makeCombatant(toInstance(ready, cell, deriveUnlocks(sandboxState())), 'player', 0, []);
    const after = makeCombatant(toInstance(ev, cell, deriveUnlocks(sandboxState())), 'player', 0, []);
    expect(after.maxHp).toBeGreaterThan(before.maxHp * 1.15);
    expect(after.name).not.toBe(before.name);
    expect(after.habits[0].action).toBe('harden'); // Cragling's evolution brings a new Instinct
    expect(before.habits[0].action).toBe('guard');
  });
});

describe('eggs, hatching and the Den', () => {
  function withEgg(): GameState {
    let st = sandboxState(T0);
    st = { ...st, tamer: { ...st.tamer, seeds: 1000 } };
    const roll = rollWild({ rng: 42 }, ['mantiss'], 6, 'swarm')!;
    return addEggs(st, [roll], T0).state;
  }

  it('hatching costs Seeds and time, and gives a creature at catch-up level with Bond 1', () => {
    let st = withEgg();
    const egg = st.eggs[0];
    st = ok(startHatch(st, egg.id, T0));
    expect(st.tamer.seeds).toBe(1000 - HATCH_COST);
    const n = st.roster.length;
    st = advance(st, T0 + HATCH_MS - 1).state;
    expect(st.roster).toHaveLength(n);
    st = advance(st, T0 + HATCH_MS).state;
    expect(st.roster).toHaveLength(n + 1);
    const c = st.roster.at(-1)!;
    expect(c.speciesId).toBe('mantiss');
    expect(c.level).toBe(Math.max(egg.level, Math.floor(12 * HATCH_RARITY_SHARE[egg.hatchRarity!])));
    expect(c.bond).toBe(1);
  });

  it('a preview fight is a read-only replay of the wild creature', () => {
    const egg = withEgg().eggs[0];
    const src = previewSource(egg);
    expect(src.readOnly).toBe(true);
    expect(src.party[0].speciesId).toBe('mantiss');
  });

  it('first catch gives Seeds and tamer XP', () => {
    let st = sandboxState(T0);
    st = { ...st, bestiary: {}, tamer: { ...st.tamer, seeds: 500 } };
    st = addEggs(st, [rollWild({ rng: 7 }, ['wispwick'], 3, 'arcanists')!], T0).state;
    st = ok(startHatch(st, st.eggs[0].id, T0));
    const after = advance(st, T0 + HATCH_MS).state;
    expect(after.tamer.xp).toBeGreaterThan(st.tamer.xp);
    expect(after.tamer.seeds).toBeGreaterThan(st.tamer.seeds);
    expect(after.bestiary.wispwick.caught).toBe(true);
  });

  it('Wild Habit extraction unlocks its pieces account-wide; the creature loses a slot and its Bond', () => {
    let st = sandboxState(T0);
    const wild = { condition: 'enemy_charging', target: 'charging_enemy', action: 'interrupt', enabled: true } as const;
    st = { ...st, roster: [...st.roster, { ...newCreature('w', 'hushfin', 10, 3, []), wildHabit: { ...wild } }], tamer: { ...st.tamer, rank: 1, xp: 0 } };
    st = { ...st, bossClears: {} };
    const before = slotInfo(st.roster.at(-1)!);
    st = ok(extractWildHabit(st, 'w'));
    const c = st.roster.at(-1)!;
    expect(c.wildHabit).toBeUndefined();
    expect(c.bond).toBe(0);
    expect(slotInfo(c).cap).toBe(before.cap - 1);
    expect(c.habits[0].action).toBe('interrupt');
    expect(st.unlocks.extra).toEqual(expect.arrayContaining(['enemy_charging', 'charging_enemy', 'interrupt']));
  });

  it('a Wild Habit fires even when its pieces are locked', () => {
    const st = { ...sandboxState(T0), bossClears: {} };
    const u = deriveUnlocks(st);
    const c = { ...newCreature('w', 'hushfin', 10, 0, []), wildHabit: { condition: 'enemy_charging', target: 'charging_enemy', action: 'interrupt', enabled: true } as const };
    expect(toInstance(c, { row: 1, col: 1 }, u).habits[0].enabled).toBe(true);
  });

  it('Training Grounds share party XP; Bond Hearth adds Bond over time', () => {
    let st = sandboxState(T0);
    st = ok(assignStation(st, 'c-pyrrhox', 'training', T0));
    st = ok(assignStation(st, 'c-mantiss', 'hearth', T0));
    const store = new Store(st);
    store.startExpedition({ type: 'brutes', difficulty: 'veteran', duo: false, autoRepeat: true }, T0);
    store.tick(T0 + 20 * MIN);
    const p = store.creature('c-pyrrhox')!;
    expect(p.level > 12 || p.xp > 0).toBe(true);
    const m = store.creature('c-mantiss')!;
    expect(m.bondXp).toBeGreaterThan(BOND_XP[4] - 1); // already full Bond in the sandbox: capped
    expect(assignStation(store.state, 'c-cragling', 'training', T0)).toMatch(/Bench it first/);
  });

  it('scouting is deterministic and returns Seeds; creatures on a trip can’t join the party', () => {
    let st = sandboxState(T0);
    st = ok(startScout(st, ['c-pyrrhox', 'c-riptusk'], 4, T0));
    const trip = st.den.trips[0];
    expect(scoutReward(st, trip)).toEqual(scoutReward(st, trip));
    const store = new Store(st);
    expect(store.place('c-pyrrhox', { row: 1, col: 0 })).toMatch(/scouting/);
    const back = finishScouts(st, T0 + 4 * 60 * MIN);
    expect(back.rewards[0].seeds).toBeGreaterThan(0);
    expect(back.state.den.trips).toHaveLength(0);
  });

  it('training and release', () => {
    let st = { ...sandboxState(T0), tamer: { rank: 6, xp: RANK_XP[5], seeds: 10_000 } };
    st = ok(trainLevel(st, 'c-pyrrhox'));
    expect(st.roster.find((c) => c.uid === 'c-pyrrhox')!.level).toBe(13);
    expect(trainLevel(st, 'c-cragling')).toMatch(/benched/);
    const n = st.roster.length;
    st = ok(release(st, 'c-pyrrhox'));
    expect(st.roster).toHaveLength(n - 1);
  });
});

describe('advance: one big step equals many small ones', () => {
  it('encounters, hatches, scouting and the Hearth interleave in time order', () => {
    let st = { ...sandboxState(T0), tamer: { rank: 6, xp: RANK_XP[5], seeds: 5000 } };
    st = addEggs(st, [rollWild({ rng: 1 }, ['sporeling'], 4, 'swarm')!, rollWild({ rng: 2 }, ['echobat'], 4, 'swarm')!], T0).state;
    st = ok(startHatch(st, st.eggs[0].id, T0));
    st = ok(startScout(st, ['c-pyrrhox', 'c-riptusk'], 1, T0));
    st = ok(assignStation(st, 'c-mantiss', 'training', T0));
    const store = new Store(st);
    store.bench('c-bramblehorn');
    expect(store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: true }, T0)).toBeNull();
    const base = store.state;
    const big = advance(base, T0 + 150 * MIN).state;
    let small = base;
    for (let t = T0; t <= T0 + 150 * MIN; t += 41_000) small = advance(small, t).state;
    small = advance(small, T0 + 150 * MIN).state;
    expect(small).toEqual(big);
    expect(big.expedition!.resolved).toBeGreaterThan(20);
    expect(big.den.trips).toHaveLength(0);
    expect(big.roster.some((c) => c.speciesId === 'sporeling' && c.uid !== 'c-sporeling')).toBe(true);
  });

  it('auto-repeat runs pick up new levels between runs', () => {
    const store = new Store(sandboxState(T0));
    store.bench('c-bramblehorn');
    store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: true }, T0);
    const lvl0 = store.state.expedition!.partySnapshot.map((p) => p.level);
    store.tick(T0 + 9 * 90_000 + 1);
    const lvl1 = store.state.expedition!.partySnapshot.map((p) => p.level);
    expect(lvl1).toEqual(store.state.party.map((p) => store.creature(p.uid)!.level));
    expect(lvl0.join()).toBe('12,12');
  });
});

describe('onboarding', () => {
  it('a new game picks a starter with one habit in a 2-slot list, plus Cragling in the Back row', () => {
    const store = new Store(initialState(T0));
    expect(store.state.roster).toHaveLength(0);
    expect(store.pickStarter('pyrrhox', T0)).toMatch(/starters/);
    expect(store.pickStarter('emberwyrm', T0)).toBeNull();
    const [starter, crag] = store.state.roster;
    expect(starter.habits).toHaveLength(1);
    expect(slotInfo(starter).slots).toBe(2);
    expect(crag.speciesId).toBe('cragling');
    expect(store.state.party.find((p) => p.uid === crag.uid)!.cell.row).toBe(2);
    expect(currentTip(store.state)).toBe('start_run');
  });

  it('every starter can attack at stage 1', () => {
    for (const s of STARTERS) {
      const store = new Store(initialState(T0));
      store.pickStarter(s, T0);
      const inst = toInstance(store.state.roster[0], { row: 0, col: 1 }, store.state.unlocks);
      expect(inst.habits[0].enabled).toBe(true);
    }
  });

  it('the tutorial’s third fight is lost as set up and won after the coached fix, for every starter', () => {
    for (const s of STARTERS) {
      const store = new Store(initialState(T0));
      store.pickStarter(s, T0);
      store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false }, T0);
      expect(planEncounter(store.state.expedition!, 2).enemies).toEqual(tutorialEnemies(2));
      store.tick(T0 + 10 * MIN);
      expect(store.state.expedition!.wipedOn).toBeLessThanOrEqual(TUTORIAL_FIGHTS.length - 1);
      expect(currentTip(store.state)).toBe('fix_fight3');
      // The coached fix.
      const melee = s === 'mantiss';
      store.place('c2', { row: 0, col: 1 });
      store.place('c1', { row: melee ? 1 : 2, col: 1 });
      store.setHabits('c2', [{ ...GUARD_HABIT }]);
      const t1 = T0 + 11 * MIN;
      store.recall(t1);
      store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false }, t1);
      store.tick(t1 + 3 * 90_000);
      expect(store.state.onboarding.tutorialDone, s).toBe(true);
    }
  });

  it('a Veteran clear prompts the Taunt habit', () => {
    let st = sandboxState(T0);
    st = { ...st, onboarding: { starter: 'emberwyrm', tutorialDone: true, tips: [] }, bossClears: {} };
    expect(currentTip(st)).not.toBe('veteran_clear');
    expect(currentTip(devClear(st, 'veteran'))).toBe('veteran_clear');
  });
});

describe('M5 acceptance: a fresh save reaches party size 3 in about 1–2 hours of mixed play', () => {
  for (const starter of STARTERS) {
    it(`${starter}: party size 3 within 2 hours, owning at least 8 creatures`, () => {
      const r = runBot({ starter, minutes: 130 });
      expect(r.party3At, r.log.map((l) => `${l.t} ${l.text}`).join('\n')).not.toBeNull();
      expect(r.party3At!).toBeGreaterThanOrEqual(45);
      expect(r.party3At!).toBeLessThanOrEqual(120);
      expect(r.ownedAtParty3!).toBeGreaterThanOrEqual(8);
    });
  }

  it('holds across different start times (most runs)', () => {
    const runs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].flatMap((i) => STARTERS.map((starter) => runBot({ starter, minutes: 130, start: Date.UTC(2026, 0, 5 + i, 9 + i * 3, 17 * i) })));
    expect(runs.every((r) => r.party3At !== null && r.party3At <= 120)).toBe(true);
    const owned = runs.map((r) => r.ownedAtParty3!);
    expect(owned.filter((n) => n >= 8).length).toBeGreaterThanOrEqual(Math.ceil(runs.length * 0.75));
  });
});
