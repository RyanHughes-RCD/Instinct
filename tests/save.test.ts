import { describe, expect, it } from 'vitest';
import { sandboxState } from '../src/game/dev';
import { Saver, loadGame, type KV } from '../src/game/persistence';
import {
  CURRENT_VERSION, SAVE_KEY, exportSave, fromSave, importSave, migrate, migrateV1toV2, migrateV2toV3, parseSave, serialize, toSave, type Migration,
} from '../src/game/save';
import { Store, initialState } from '../src/game/store';

const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);

class MemoryStorage implements KV {
  data = new Map<string, string>();
  writes = 0;
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.writes++;
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

function playedStore(): Store {
  const store = new Store(sandboxState(T0));
  store.place('c-mantiss', { row: 1, col: 3 });
  store.setHabits('c-cragling', [{ condition: 'self_hp_below', param: 40, target: 'self', action: 'guard', enabled: true }]);
  store.savePreset('Swarm test');
  store.startExpedition({ type: 'swarm', difficulty: 'veteran', duo: false, autoRepeat: true }, T0);
  store.tick(T0 + 10 * 60_000);
  return store;
}

/** A save as the M2–M4 builds wrote it (version 1). */
function v1Save(): Record<string, unknown> {
  return {
    version: 1, createdAt: T0, lastSeenAt: T0 + 1000,
    tamer: { rank: 1, xp: 0, seeds: 345 },
    unlocked: { conditions: ['always'], targets: ['self'], actions: ['guard'], effects: [], compounds: [], params: [] },
    limits: { partySize: 3, gridCols: 3 },
    creatures: [
      { uid: 'c-cragling', speciesId: 'cragling', level: 12, xp: 0, bond: 4, bondXp: 0, slotsLost: 0, habits: [{ condition: 'always', target: 'nearest_enemy', action: 'rock_slam', enabled: true }] },
      { uid: 'c-sporeling', speciesId: 'sporeling', level: 12, xp: 0, bond: 2, bondXp: 0, slotsLost: 0, habits: [] },
    ],
    party: [{ uid: 'c-cragling', cell: { row: 0, col: 1 } }, { uid: 'c-sporeling', cell: { row: 2, col: 1 } }],
    presets: [],
    bossClears: { ironhide_behemoth: ['novice', 'veteran'] },
    den: { capacity: 0, stations: {} }, eggs: [], endlessRecord: 0, habitTemplates: [], bestiary: {},
    bounties: { weekId: '', ids: [], completed: [] },
  };
}

describe('save format', () => {
  it('round-trips the game state', () => {
    const store = playedStore();
    const save = toSave(store.state);
    expect(save.version).toBe(CURRENT_VERSION);
    const back = fromSave(JSON.parse(serialize(save)));
    expect(back).toEqual({ ...store.state, fightId: back.fightId });
  });

  it('does not store unlocks: they are derived from rank, clears, extraction and the shop', () => {
    const save = toSave(playedStore().state) as unknown as Record<string, unknown>;
    expect(save.unlocks).toBeUndefined();
    const hacked = { ...save, tamer: { rank: 10, xp: 0, seeds: 0 } };
    const r = parseSave(JSON.stringify(hacked));
    expect(r.ok && fromSave(r.save).tamer.rank).toBe(1);
  });

  it('keeps presets, eggs, the Den and onboarding', () => {
    const save = toSave(playedStore().state);
    expect(save.presets[0].name).toBe('Swarm test');
    expect(save.presets[0].party.find((p) => p.uid === 'c-cragling')!.habits[0].action).toBe('guard');
    expect(save.den.capacity).toBeGreaterThan(0);
    expect(save.onboarding.tutorialDone).toBe(true);
  });

  it('export/import is base64 JSON and round-trips', () => {
    const save = toSave(playedStore().state);
    const text = exportSave(save);
    expect(text).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(JSON.parse(atob(text)).version).toBe(CURRENT_VERSION);
    const r = importSave(`  ${text.slice(0, 20)}\n${text.slice(20)} `);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.save).toEqual(save);
  });

  it('keeps non-ASCII names intact through export', () => {
    const save = toSave(sandboxState(T0));
    (save.creatures[0] as { name?: string }).name = 'Crâg 🌿';
    const r = importSave(exportSave(save));
    expect(r.ok && (r.save.creatures[0] as { name?: string }).name).toBe('Crâg 🌿');
  });

  it('rejects junk with a readable error', () => {
    expect(importSave('')).toEqual({ ok: false, error: expect.stringMatching(/Paste/) });
    expect(importSave('not base64 at all!!')).toEqual({ ok: false, error: expect.stringMatching(/base64/) });
    expect(importSave(btoa('{oops'))).toEqual({ ok: false, error: expect.stringMatching(/JSON/) });
    expect(parseSave('[]')).toEqual({ ok: false, error: expect.stringMatching(/object/) });
    expect(parseSave('{"createdAt":1}')).toEqual({ ok: false, error: expect.stringMatching(/version/) });
    const bad = toSave(sandboxState(T0));
    bad.creatures[0].speciesId = 'missingno';
    expect(parseSave(JSON.stringify(bad))).toEqual({ ok: false, error: expect.stringMatching(/unknown species missingno/) });
    const badParty = toSave(sandboxState(T0));
    badParty.party.push({ uid: 'ghost', cell: { row: 0, col: 0 } });
    expect(parseSave(JSON.stringify(badParty))).toEqual({ ok: false, error: expect.stringMatching(/party/) });
    const badExp = toSave(playedStore().state);
    (badExp.expedition as unknown as Record<string, unknown>).seed = 'x';
    expect(parseSave(JSON.stringify(badExp))).toEqual({ ok: false, error: expect.stringMatching(/seed/) });
    const badEgg = toSave(sandboxState(T0));
    badEgg.eggs.push({ id: 'egg1', speciesId: 'nope', level: 1, shiny: false, from: 'swarm', foundAt: 0 });
    expect(parseSave(JSON.stringify(badEgg))).toEqual({ ok: false, error: expect.stringMatching(/eggs/) });
  });

  it('rejects a save from a newer version', () => {
    const s = { ...toSave(initialState(T0)), version: CURRENT_VERSION + 1 };
    expect(parseSave(JSON.stringify(s))).toEqual({ ok: false, error: expect.stringMatching(/newer version/) });
  });

  it('a new game (no starter yet) saves and loads', () => {
    const r = parseSave(serialize(toSave(initialState(T0))));
    expect(r.ok).toBe(true);
    if (r.ok) expect(fromSave(r.save).onboarding.starter).toBeNull();
  });
});

describe('migrations', () => {
  it('v1 → v2 keeps creatures, party, Seeds and clears, and rebuilds rank from the clears', () => {
    const r = parseSave(JSON.stringify(v1Save()));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const st = fromSave(r.save);
    expect(st.tamer.seeds).toBe(345);
    expect(st.tamer.xp).toBe(60 + 40 + 150 + 80);
    expect(st.tamer.rank).toBe(3);
    expect(st.roster.map((c) => c.uid)).toEqual(['c-cragling', 'c-sporeling']);
    expect(st.roster[0].bond).toBe(4);
    expect(st.roster[0].bondXp).toBe(56);
    expect(st.party).toHaveLength(2);
    expect(st.unlocks.stage).toBe(3);
    expect(st.unlocks.partySize).toBe(3);
    expect(st.onboarding.tutorialDone).toBe(true);
    expect(st.den.capacity).toBe(30);
  });

  it('v1 → v2 fills XP and party on old expedition results', () => {
    const v1 = v1Save();
    const store = new Store(sandboxState(T0));
    store.bench('c-bramblehorn');
    store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false }, T0);
    store.tick(T0 + 3 * 90_000);
    const exp = structuredClone(store.state.expedition!) as unknown as Record<string, unknown>;
    exp.partySnapshot = (exp.partySnapshot as Record<string, unknown>[]).filter((p) => p.uid === 'c-cragling' || p.uid === 'c-sporeling');
    exp.results = (exp.results as Record<string, unknown>[]).map(({ xp: _x, party: _p, ...rest }) => rest);
    const r = parseSave(JSON.stringify({ ...v1, expedition: exp }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.save.expedition!.results.every((x) => x.xp === 0 && Array.isArray(x.party))).toBe(true);
  });

  it('runs each step in order from an older version', () => {
    const v1 = v1Save();
    // A pretend version 0 that kept seeds at the top level.
    const { tamer, ...rest } = v1;
    const v0 = { ...rest, version: 0, seeds: 77, tamer: { ...(tamer as object), seeds: undefined } };
    const steps: Record<number, Migration> = {
      0: (s) => {
        const { seeds, ...r } = s;
        return { ...r, version: 1, tamer: { ...(r.tamer as object), seeds } };
      },
      1: migrateV1toV2,
      2: migrateV2toV3,
    };
    const r = parseSave(JSON.stringify(v0), steps);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.save.tamer.seeds).toBe(77);
  });

  it('v2 → v3 adds an empty inventory and fresh banners', () => {
    const { loot: _l, banners: _b, ...v2 } = { ...toSave(sandboxState(T0)), version: 2 };
    const r = parseSave(JSON.stringify(v2));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.save.version).toBe(3);
      expect(r.save.loot).toEqual({ items: [], runes: [], dust: 0 });
      expect(r.save.banners.moonstones).toBe(0);
    }
  });

  it('fails clearly when a step is missing or wrong', () => {
    expect(migrate({ version: 0 }, {})).toMatch(/No migration from save version 0/);
    expect(migrate({ version: 0 }, { 0: (s) => ({ ...s, version: 5 }) })).toMatch(/did not produce version 1/);
    expect(migrate({ version: -1 })).toMatch(/valid version/);
  });

  it('a current save passes through unchanged', () => {
    const s = toSave(initialState(T0)) as unknown as Record<string, unknown>;
    expect(migrate(s)).toBe(s);
  });
});

describe('persistence', () => {
  it('loads a saved game, or starts fresh', () => {
    const storage = new MemoryStorage();
    expect(loadGame(storage, T0).fresh).toBe(true);
    const store = playedStore();
    storage.setItem(SAVE_KEY, serialize(toSave(store.state)));
    const r = loadGame(storage, T0 + 1);
    expect(r.fresh).toBe(false);
    expect(r.state.expedition).toEqual(store.state.expedition);
  });

  it('keeps a damaged save as a backup and starts fresh', () => {
    const storage = new MemoryStorage();
    storage.setItem(SAVE_KEY, '{"version":1}');
    const r = loadGame(storage, T0);
    expect(r.fresh).toBe(true);
    expect(r.error).toBeTruthy();
    expect(storage.getItem(`${SAVE_KEY}-broken`)).toBe('{"version":1}');
  });

  it('debounces saves to one write per 2 seconds and flushes on demand', () => {
    const storage = new MemoryStorage();
    const store = new Store(sandboxState(T0));
    const timers: { fn: () => void; ms: number }[] = [];
    const saver = new Saver(store, storage, (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length as unknown as ReturnType<typeof setTimeout>;
    }, () => {});
    store.setFight('backline_casters');
    store.bench('c-sporeling');
    store.dismissTip('first_egg');
    expect(timers).toHaveLength(1);
    expect(timers[0].ms).toBe(2000);
    expect(storage.writes).toBe(0);
    timers[0].fn();
    expect(storage.writes).toBe(1);
    expect(loadGame(storage, T0).state.party.map((p) => p.uid)).not.toContain('c-sporeling');
    store.bench('c-cragling');
    saver.flush();
    expect(storage.writes).toBe(2);
    saver.dispose();
  });

  it('uses the global timers without rebinding them (browsers throw "Illegal invocation")', () => {
    const real = globalThis.setTimeout;
    const calls: unknown[] = [];
    // Like a browser: the timer only works when called with the global (or no) receiver.
    const strict = function (this: unknown, fn: () => void) {
      if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation');
      calls.push(fn);
      return 1;
    };
    globalThis.setTimeout = strict as unknown as typeof setTimeout;
    try {
      const store = new Store(sandboxState(T0));
      const saver = new Saver(store, new MemoryStorage());
      expect(() => store.setFight('backline_casters')).not.toThrow();
      expect(calls).toHaveLength(1);
      saver.dispose();
    } finally {
      globalThis.setTimeout = real;
    }
  });
});
