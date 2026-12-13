import { describe, expect, it } from 'vitest';
import { Saver, loadGame, type KV } from '../src/game/persistence';
import {
  CURRENT_VERSION, SAVE_KEY, exportSave, fromSave, importSave, migrate, parseSave, serialize, toSave, type Migration,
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
  const store = new Store(initialState(T0));
  store.setUnlocks({ stage: 5, partySize: 3, gridCols: 4 });
  store.place('c-mantiss', { row: 1, col: 3 });
  store.setHabits('c-cragling', [{ condition: 'self_hp_below', param: 40, target: 'self', action: 'guard', enabled: true }]);
  store.startExpedition({ type: 'swarm', difficulty: 'veteran', duo: false, autoRepeat: true }, T0);
  store.tick(T0 + 10 * 60_000);
  return store;
}

describe('save format', () => {
  it('round-trips the game state', () => {
    const store = playedStore();
    const save = toSave(store.state);
    expect(save.version).toBe(CURRENT_VERSION);
    const back = fromSave(JSON.parse(serialize(save)));
    expect(back).toEqual({ ...store.state, fightId: back.fightId });
    expect(back.unlocks).toEqual({ stage: 5, partySize: 3, gridCols: 4 });
  });

  it('stores unlocks as lists, as in DESIGN.md', () => {
    const save = toSave(playedStore().state);
    expect(save.unlocked.actions).toContain('shield');
    expect(save.unlocked.actions).not.toContain('emit_rally');
    expect(save.unlocked.conditions).toContain('always');
    expect(save.limits).toEqual({ partySize: 3, gridCols: 4 });
    expect(save.creatures.find((c) => c.uid === 'c-cragling')!.habits[0].action).toBe('guard');
  });

  it('export/import is base64 JSON and round-trips', () => {
    const save = toSave(playedStore().state);
    const text = exportSave(save);
    expect(text).toMatch(/^[A-Za-z0-9+/=]+$/);
    expect(JSON.parse(atob(text)).version).toBe(1);
    const r = importSave(`  ${text.slice(0, 20)}\n${text.slice(20)} `);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.save).toEqual(save);
  });

  it('keeps non-ASCII names intact through export', () => {
    const save = toSave(initialState(T0));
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
    const bad = toSave(initialState(T0));
    bad.creatures[0].speciesId = 'missingno';
    expect(parseSave(JSON.stringify(bad))).toEqual({ ok: false, error: expect.stringMatching(/unknown species missingno/) });
    const badParty = toSave(initialState(T0));
    badParty.party.push({ uid: 'ghost', cell: { row: 0, col: 0 } });
    expect(parseSave(JSON.stringify(badParty))).toEqual({ ok: false, error: expect.stringMatching(/party/) });
    const badExp = toSave(playedStore().state);
    (badExp.expedition as unknown as Record<string, unknown>).seed = 'x';
    expect(parseSave(JSON.stringify(badExp))).toEqual({ ok: false, error: expect.stringMatching(/seed/) });
  });

  it('rejects a save from a newer version', () => {
    const s = { ...toSave(initialState(T0)), version: CURRENT_VERSION + 1 };
    expect(parseSave(JSON.stringify(s))).toEqual({ ok: false, error: expect.stringMatching(/newer version/) });
  });
});

describe('migrations', () => {
  it('runs each step in order from an older version', () => {
    const v1 = toSave(initialState(T0)) as unknown as Record<string, unknown>;
    // A pretend version 0 that kept seeds at the top level and had no lastSeenAt.
    const { tamer, lastSeenAt: _drop, ...rest } = v1;
    const v0 = { ...rest, version: 0, seeds: 77, tamer: { ...(tamer as object), seeds: undefined } };
    const steps: Record<number, Migration> = {
      0: (s) => {
        const { seeds, ...r } = s;
        return { ...r, version: 1, tamer: { ...(r.tamer as object), seeds } };
      },
    };
    const r = parseSave(JSON.stringify(v0), steps);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.save.tamer.seeds).toBe(77);
      expect(r.save.lastSeenAt).toBe(T0); // filled from createdAt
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
    const store = new Store(initialState(T0));
    const timers: { fn: () => void; ms: number }[] = [];
    const saver = new Saver(store, storage, (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length as unknown as ReturnType<typeof setTimeout>;
    }, () => {});
    store.setFight('backline_casters');
    store.bench('c-sporeling');
    store.setUnlocks({ stage: 3, partySize: 2, gridCols: 3 });
    expect(timers).toHaveLength(1);
    expect(timers[0].ms).toBe(2000);
    expect(storage.writes).toBe(0);
    timers[0].fn();
    expect(storage.writes).toBe(1);
    expect(loadGame(storage, T0).state.unlocks.stage).toBe(3);
    store.bench('c-cragling');
    saver.flush();
    expect(storage.writes).toBe(2);
    saver.dispose();
  });
});
