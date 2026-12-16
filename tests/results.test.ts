// The run results splash (DECISIONS.md "Run results splash"): built from a
// real night that ends in a wipe.
import { describe, expect, it } from 'vitest';
import { runEnded, runResults } from '../src/game/results';
import { overnight } from './overnightKit';

describe('run results', () => {
  const { store, summary } = overnight({ hours: 7 });
  const e = store.state.expedition!;

  it('a night that ends in a wipe counts as an ended run', () => {
    expect(runEnded(summary)).toBe(true);
    expect(runEnded({ ...summary, wiped: false, completed: false })).toBe(false);
  });

  it('lists the party with their level ups, the run progress and the loot found', () => {
    const r = runResults(store.state, e, summary);
    expect(r.outcome).toBe('wiped');
    expect(r.headline).toMatch(/^Wiped on Run \d+ · /);
    expect(r.place).toContain('Novice');
    expect(r.party.map((m) => m.uid).sort()).toEqual(e.partySnapshot.map((p) => p.uid).sort());
    for (const m of r.party) {
      expect(m.levelFrom).toBe(6);
      expect(m.level).toBeGreaterThan(m.levelFrom);
      expect(m.xpPct).toBeGreaterThanOrEqual(0);
      expect(m.xpPct).toBeLessThanOrEqual(100);
    }
    expect(r.stats.find((s) => s.label === 'Rooms cleared')?.value).toBe(String(e.encountersCleared));
    expect(r.stats.find((s) => s.label === 'Seeds')?.value).toBe(`+${e.seedsEarned}`);
    expect(r.items.length).toBe(summary.items);
    expect(r.runes.length).toBe(summary.runes);
    const order = ['common', 'uncommon', 'rare', 'legendary'];
    for (let i = 1; i < r.items.length; i++) expect(order.indexOf(r.items[i - 1].rarity)).toBeGreaterThanOrEqual(order.indexOf(r.items[i].rarity));
  });
});
