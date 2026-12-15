import { describe, expect, it } from 'vitest';
import { EXPEDITION, enemyType } from '../src/data/expeditions';
import { blueprint } from '../src/data/registry';
import type { CreatureInstance } from '../src/data/types';
import {
  MAX_OFFLINE_ENCOUNTERS, catchUp, dueCount, isOver, maxHpOf, planEncounter, resolveNext, startExpedition, wipeBattle,
  type ExpeditionParams, type ExpeditionState,
} from '../src/game/expedition';
import { exportSave, fromSave, importSave, toSave } from '../src/game/save';
import { Store } from '../src/game/store';
import { sandboxState } from '../src/game/dev';
import { runBattle } from '../src/sim/battle';
import { h } from './helpers';

const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);
const MIN = 60_000;

const lv12 = (uid: string, speciesId: string, row: number, col: number, habits = [] as CreatureInstance['habits']): CreatureInstance =>
  ({ uid, speciesId, level: 12, cell: { row, col }, habits });

const heal = [h('ally_hp_below', 'lowest_hp_ally', 'mend', 70)];
const NOVICE_DUO = [lv12('a', 'cragling', 0, 1), lv12('s', 'sporeling', 2, 1, [...heal, h('always', 'nearest_enemy', 'spore_cloud')])];
const VETERAN_TRIO = [
  lv12('a', 'cragling', 0, 1, [h('sunder_at_least', 'boss', 'taunt', 3)]),
  lv12('b', 'bramblehorn', 0, 0, [h('sunder_at_least', 'boss', 'taunt', 3), h('always', 'nearest_enemy', 'horn_jab')]),
  lv12('s', 'sporeling', 2, 1, heal),
];

function start(params: Partial<ExpeditionParams>, party: CreatureInstance[], seed = 1): ExpeditionState {
  const e = startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false, ...params }, party, seed, T0);
  if (typeof e === 'string') throw new Error(e);
  return e;
}

describe('encounter generation', () => {
  it('is deterministic from the run seed', () => {
    const a = start({ difficulty: 'veteran' }, VETERAN_TRIO, 42);
    const b = start({ difficulty: 'veteran' }, VETERAN_TRIO, 42);
    const c = start({ difficulty: 'veteran' }, VETERAN_TRIO, 43);
    const plans = (e: ExpeditionState) => Array.from({ length: 18 }, (_, i) => planEncounter(e, i));
    expect(plans(a)).toEqual(plans(b));
    expect(JSON.stringify(plans(a))).not.toEqual(JSON.stringify(plans(c)));
  });

  it('puts the Rest stop at encounter 4 and the boss at encounter 9, every run', () => {
    const e = start({ type: 'swarm', difficulty: 'veteran' }, VETERAN_TRIO);
    for (const run of [0, 1, 2]) {
      const base = run * EXPEDITION.slots;
      expect(planEncounter(e, base + EXPEDITION.restSlot).kind).toBe('rest');
      expect(planEncounter(e, base + EXPEDITION.restSlot).enemies).toHaveLength(0);
      const boss = planEncounter(e, base + EXPEDITION.bossSlot);
      expect(boss.kind).toBe('boss');
      expect(boss.enemies[0].speciesId).toBe(enemyType('swarm').bossId);
      expect(planEncounter(e, base).kind).toBe('fight');
    }
  });

  it('generates every MVP type at every difficulty, with levels inside the band', () => {
    for (const type of ['brutes', 'swarm', 'arcanists', 'undead'] as const) {
      for (const difficulty of ['novice', 'veteran', 'heroic', 'mythic'] as const) {
        const party = difficulty === 'novice' ? NOVICE_DUO : VETERAN_TRIO;
        const e = start({ type, difficulty }, party, 9);
        for (let i = 0; i < EXPEDITION.slots; i++) {
          const p = planEncounter(e, i);
          if (p.kind === 'rest') continue;
          expect(p.enemies.length).toBeGreaterThan(0);
          for (const en of p.enemies) expect(() => blueprint(en.speciesId)).not.toThrow();
          // Every planned battle actually runs.
          expect(['player', 'enemy']).toContain(runBattle(party, p.enemies, p.seed, { rules: p.rules }).winner);
        }
      }
    }
  });

  it('caps heavy Brutes per fight and keeps them out of the boss fight', () => {
    const e = start({ difficulty: 'mythic' }, VETERAN_TRIO, 5);
    const heavy = new Set(enemyType('brutes').table.filter((x) => x.heavy).map((x) => x.speciesId));
    for (let i = 0; i < 27; i++) {
      const p = planEncounter(e, i);
      const n = p.enemies.filter((x) => heavy.has(x.speciesId)).length;
      expect(n).toBeLessThanOrEqual(p.kind === 'boss' ? 0 : enemyType('brutes').heavyMax!);
    }
  });

  it('Duo allows 2 creatures and fields fewer, lower-level enemies', () => {
    expect(startExpedition({ type: 'brutes', difficulty: 'veteran', duo: true, autoRepeat: false }, VETERAN_TRIO, 1, T0)).toMatch(/allows 2/);
    const duo = start({ difficulty: 'veteran', duo: true }, NOVICE_DUO, 3);
    const solo = start({ difficulty: 'veteran' }, VETERAN_TRIO, 3);
    let duoEnemies = 0;
    let soloEnemies = 0;
    for (let i = 0; i < 27; i++) {
      duoEnemies += planEncounter(duo, i).enemies.length;
      soloEnemies += planEncounter(solo, i).enemies.length;
      if (planEncounter(duo, i).kind === 'fight') {
        expect(planEncounter(duo, i).enemies[0].level).toBeLessThanOrEqual(planEncounter(solo, i).enemies[0].level);
      }
    }
    expect(duoEnemies).toBeLessThan(soloEnemies);
  });

  it('rejects parties that are too big or too wide', () => {
    expect(startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false }, VETERAN_TRIO, 1, T0)).toMatch(/allows 2/);
    const wide = [lv12('a', 'cragling', 0, 3)];
    expect(startExpedition({ type: 'brutes', difficulty: 'veteran', duo: false, autoRepeat: false }, wide, 1, T0)).toMatch(/3-column/);
    expect(startExpedition({ type: 'constructs', difficulty: 'novice', duo: false, autoRepeat: false }, NOVICE_DUO, 1, T0)).toMatch(/aren't available/);
  });
});

describe('resolving encounters', () => {
  it('carries HP between fights and heals 50% (reviving the fainted) at the Rest stop', () => {
    let e = start({ difficulty: 'veteran' }, VETERAN_TRIO, 1);
    for (let i = 0; i < EXPEDITION.restSlot; i++) e = resolveNext(e).state;
    expect(isOver(e)).toBe(false);
    // Force a fainted and a hurt creature going into the rest stop.
    const maxA = maxHpOf(VETERAN_TRIO[0]);
    const maxS = maxHpOf(VETERAN_TRIO[2]);
    e = { ...e, hp: { ...e.hp, a: 0, s: 10 } };
    const rested = resolveNext(e).state;
    expect(rested.results.at(-1)!.kind).toBe('rest');
    expect(rested.hp.a).toBe(Math.floor(maxA / 2));
    expect(rested.hp.s).toBe(Math.min(maxS, 10 + Math.floor(maxS / 2)));
  });

  it('fainted creatures sit out until the rest stop', () => {
    let e = start({ difficulty: 'veteran' }, VETERAN_TRIO, 1);
    e = { ...e, hp: { ...e.hp, a: 0 } };
    const plan = planEncounter(e, 0);
    const r = resolveNext(e).state;
    expect(r.hp.a).toBe(0);
    expect(plan.kind).toBe('fight');
  });

  it('a wipe stops the run, and the wipe can be replayed exactly', () => {
    const weak = [lv12('s', 'sporeling', 2, 1, heal)].map((c) => ({ ...c, level: 1 }));
    let e = start({ difficulty: 'mythic' }, weak, 4);
    e = catchUp(e, T0 + 60 * MIN).state;
    expect(e.wipedOn).toBeDefined();
    expect(isOver(e)).toBe(true);
    expect(e.resolved).toBe(e.wipedOn! + 1);
    expect(catchUp(e, T0 + 600 * MIN).results).toHaveLength(0);
    const w = wipeBattle(e)!;
    expect(w.result.winner).toBe('enemy');
    expect(w.result.frames).toBeDefined();
  });

  it('auto-repeat goes on to the next lap after the boss, with a breather but no full heal', () => {
    const e0 = start({ autoRepeat: true }, NOVICE_DUO, 1);
    let e = e0;
    for (let i = 0; i < EXPEDITION.slots; i++) e = resolveNext(e).state;
    expect(e.results.at(-1)!.kind).toBe('boss');
    expect(e.results.at(-1)!.won).toBe(true);
    expect(e.runsCompleted).toBe(1);
    expect(e.completed).toBe(false);
    // HP carries over (plus the post-boss breather), so it never exceeds max and a fainted creature stays down.
    for (const p of NOVICE_DUO) expect(e.hp[p.uid]).toBeLessThanOrEqual(maxHpOf(p));
    expect(planEncounter(e, e.resolved).run).toBe(1);
    // Without auto-repeat the run completes instead.
    let once = start({ autoRepeat: false }, NOVICE_DUO, 1);
    for (let i = 0; i < EXPEDITION.slots; i++) once = resolveNext(once).state;
    expect(once.completed).toBe(true);
    expect(isOver(once)).toBe(true);
  });

  it('a Veteran Behemoth run is cleared with the tank swap', () => {
    // M8: the healer's Mends now cost SP for the whole run, so the trio is a level
    // above the boss to arrive with enough left (10/10 seeds; 0/10 without the swap).
    const trio = VETERAN_TRIO.map((p) => ({ ...p, level: 13, habits: p.speciesId === 'sporeling' ? [h('ally_hp_below', 'lowest_hp_ally', 'mend', 60)] : p.habits }));
    let e = start({ difficulty: 'veteran' }, trio, 1);
    e = catchUp(e, T0 + 9 * 90_000).state;
    expect(e.completed).toBe(true);
    expect(e.results.at(-1)!.kind).toBe('boss');
  });
});

describe('offline catch-up', () => {
  it('30 minutes away resolves 20 encounters (or stops at a wipe)', () => {
    for (const seed of [1, 2, 3]) {
      const e = start({ difficulty: 'veteran', autoRepeat: true }, VETERAN_TRIO, seed);
      const r = catchUp(e, T0 + 30 * MIN);
      if (r.state.wipedOn === undefined) expect(r.results).toHaveLength(20);
      else expect(r.results).toHaveLength(r.state.wipedOn + 1);
      expect(r.capped).toBe(false);
    }
  });

  it('nothing happens before the first 90 seconds', () => {
    const e = start({}, NOVICE_DUO);
    expect(catchUp(e, T0 + 89_999).results).toHaveLength(0);
    expect(catchUp(e, T0 + 90_000).results).toHaveLength(1);
  });

  it('caps offline progress at 8 hours', () => {
    const e = start({ autoRepeat: true }, NOVICE_DUO, 1);
    const now = T0 + 24 * 60 * MIN;
    const t = performance.now();
    const r = catchUp(e, now);
    expect(performance.now() - t).toBeLessThan(2000); // DESIGN.md: 8 hours of catch-up in under 2 s
    expect(r.capped).toBe(true);
    expect(MAX_OFFLINE_ENCOUNTERS).toBe(320);
    expect(r.state.resolved).toBeLessThanOrEqual(MAX_OFFLINE_ENCOUNTERS);
    if (!isOver(r.state)) {
      expect(r.state.resolved).toBe(MAX_OFFLINE_ENCOUNTERS);
      // The clock moved forward: nothing more is due right now.
      expect(dueCount(r.state, now)).toBe(r.state.resolved);
    }
  });

  it('catching up in small steps gives the same result as one big step', () => {
    const e = start({ difficulty: 'veteran', autoRepeat: true }, VETERAN_TRIO, 7);
    const big = catchUp(e, T0 + 45 * MIN).state;
    let small = e;
    for (let t = T0; t <= T0 + 45 * MIN; t += 37_000) small = catchUp(small, t).state;
    small = catchUp(small, T0 + 45 * MIN).state;
    expect(small).toEqual(big);
  });

  it('the same save on two devices produces identical results', () => {
    const store = new Store(sandboxState(T0));
    expect(store.startExpedition({ type: 'undead', difficulty: 'veteran', duo: false, autoRepeat: true }, T0)).toBeNull();
    store.tick(T0 + 5 * MIN);
    const text = exportSave(toSave(store.state));
    const devices = [1, 2].map(() => {
      const r = importSave(text);
      if (!r.ok) throw new Error(r.error);
      return new Store(fromSave(r.save));
    });
    // Device 1 checks in every few minutes; device 2 opens once, much later.
    for (let t = T0 + 6 * MIN; t < T0 + 40 * MIN; t += 3 * MIN) devices[0].tick(t);
    devices[0].tick(T0 + 40 * MIN);
    devices[1].tick(T0 + 40 * MIN);
    const a = devices[0].state;
    const b = devices[1].state;
    expect(a.expedition).toEqual(b.expedition);
    expect(a.tamer).toEqual(b.tamer);
    expect(a.bossClears).toEqual(b.bossClears);
    expect(a.expedition!.resolved).toBeGreaterThan(4); // progressed after the export (this party wipes on the boss)
  });
});

describe('store', () => {
  it('banks Seeds and records first boss clears', () => {
    const store = new Store(sandboxState(T0));
    store.load({
      ...store.state,
      bossClears: {},
      party: [{ uid: 'c-cragling', cell: { row: 0, col: 1 } }, { uid: 'c-sporeling', cell: { row: 2, col: 1 } }],
    });
    expect(store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false }, T0)).toBeNull();
    const s = store.tick(T0 + 9 * 90_000);
    expect(s.results).toHaveLength(9);
    expect(s.completed).toBe(true);
    expect(s.seeds).toBeGreaterThan(0);
    expect(store.state.tamer.seeds).toBe(s.seeds);
    expect(store.state.expedition!.seedsEarned).toBe(s.seeds);
    expect(store.state.bossClears.ironhide_behemoth).toEqual(['novice']);
    expect(s.newClears).toEqual(['Novice']);
    expect(s.eggsFound).toBeGreaterThanOrEqual(1); // a first clear always brings an egg
    expect(store.state.unlocks.stage).toBe(2);
    store.recall(T0 + 9 * 90_000);
    expect(store.state.expedition).toBeNull();
    expect(store.state.tamer.seeds).toBe(s.seeds);
  });

  it('the run uses a snapshot: editing habits later does not change it', () => {
    const store = new Store(sandboxState(T0));
    store.load({ ...store.state, party: [{ uid: 'c-cragling', cell: { row: 0, col: 1 } }, { uid: 'c-sporeling', cell: { row: 2, col: 1 } }] });
    store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: true }, T0);
    const before = structuredClone(store.state.expedition!.partySnapshot);
    store.setHabits('c-cragling', []);
    expect(store.state.expedition!.partySnapshot).toEqual(before);
  });
});
