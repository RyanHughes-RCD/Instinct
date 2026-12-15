// M10: banners, pity, 10-pulls, the featured rotation, Moonstones and Essence.
import { describe, expect, it } from 'vitest';
import { BANNER_EPICS, CREATURE_BANNER, GEAR_BANNER, MOONSTONES, PULL_COST } from '../src/data/banners';
import { EXPEDITION } from '../src/data/expeditions';
import { blueprint } from '../src/data/registry';
import {
  attuneWithEssence, bossMoonstones, featured, grantMoonstones, pityLeft, pull, releaseEssence, type PullResult,
} from '../src/game/banners';
import { release } from '../src/game/den';
import { sandboxState } from '../src/game/dev';
import type { GameState } from '../src/game/store';

const rich = (n = 1e6): GameState => grantMoonstones(sandboxState(0), n);
const rarityOf = (r: PullResult) => (r.kind === 'creature' ? r.rarity : r.kind === 'item' ? r.item.rarity : 'uncommon');

function pullMany(st: GameState, banner: 'creature' | 'gear', n: number): { st: GameState; results: PullResult[] } {
  const all: PullResult[] = [];
  for (let i = 0; i < n; i++) {
    const o = pull(st, banner, 1, 0);
    if (typeof o === 'string') throw new Error(o);
    st = { ...o.state, eggs: [], loot: { ...o.state.loot, items: [], runes: [] } };
    all.push(...o.results);
  }
  return { st, results: all };
}

describe('banners', () => {
  it('costs 100 a pull and 900 for ten; refuses without enough Moonstones', () => {
    const st = grantMoonstones(sandboxState(0), 950);
    expect(pull(st, 'creature', 10, 0)).not.toBeTypeOf('string');
    const o = pull(st, 'creature', 10, 0) as { state: GameState };
    expect(o.state.banners.moonstones).toBe(950 - PULL_COST.ten);
    expect(pull(o.state, 'creature', 1, 0)).toMatch(/Needs 100/);
  });

  it('creature rates are close to 70 / 25 / 5 and pity guarantees an Epic by pull 60', () => {
    const { results } = pullMany(rich(), 'creature', 3000);
    const n = (r: string) => results.filter((x) => rarityOf(x) === r).length / results.length;
    expect(n('common')).toBeGreaterThan(0.64);
    expect(n('rare')).toBeGreaterThan(0.21);
    expect(n('epic')).toBeGreaterThan(0.045);
    let since = 0;
    for (const r of results) {
      since = rarityOf(r) === 'epic' ? 0 : since + 1;
      expect(since).toBeLessThan(CREATURE_BANNER.pity);
    }
  });

  it('the first Epic after a non-featured one is the featured one', () => {
    const { results } = pullMany(rich(), 'creature', 3000);
    const epics = results.filter((r): r is Extract<PullResult, { kind: 'creature' }> => r.kind === 'creature' && r.rarity === 'epic');
    for (let i = 1; i < epics.length; i++) if (!epics[i - 1].featured) expect(epics[i].featured).toBe(true);
    expect(epics.every((e) => blueprint(e.speciesId).rarity === 'epic')).toBe(true);
  });

  it('gear rates are close to 60 / 32 / 8 and pity guarantees a Legendary by pull 40', () => {
    const { results } = pullMany(rich(), 'gear', 3000);
    const leg = results.filter((x) => rarityOf(x) === 'legendary').length / results.length;
    expect(leg).toBeGreaterThan(0.07);
    expect(results.some((r) => r.kind === 'rune')).toBe(true);
    let since = 0;
    for (const r of results) {
      since = rarityOf(r) === 'legendary' ? 0 : since + 1;
      expect(since).toBeLessThan(GEAR_BANNER.pity);
    }
  });

  it('a 10-pull always has at least one Rare', () => {
    let st = rich();
    for (let i = 0; i < 200; i++) {
      for (const banner of ['creature', 'gear'] as const) {
        const o = pull(st, banner, 10, 0) as { state: GameState; results: PullResult[] };
        expect(o.results).toHaveLength(10);
        expect(o.results.some((r) => !['common', 'uncommon'].includes(rarityOf(r)))).toBe(true);
        st = { ...o.state, eggs: [], loot: { ...o.state.loot, items: [], runes: [] } };
      }
    }
  });

  it('pulls are deterministic and pity carries across weeks', () => {
    const a = pull(rich(), 'creature', 10, 0) as { results: PullResult[]; state: GameState };
    const b = pull(rich(), 'creature', 10, 0) as { results: PullResult[] };
    expect(JSON.stringify(a.results)).toBe(JSON.stringify(b.results));
    const left = pityLeft(a.state, 'creature');
    const next = pull(a.state, 'creature', 1, EXPEDITION.weekMs * 3) as { state: GameState; results: PullResult[] };
    if (rarityOf(next.results[0]) !== 'epic') expect(pityLeft(next.state, 'creature')).toBe(left - 1);
  });

  it('the featured picks rotate weekly', () => {
    const weeks = Array.from({ length: 12 }, (_, w) => featured(w * EXPEDITION.weekMs));
    expect(new Set(weeks.map((f) => f.epic)).size).toBeGreaterThan(1);
    expect(new Set(weeks.map((f) => f.legendary)).size).toBeGreaterThan(1);
    expect(weeks.every((f) => BANNER_EPICS.includes(f.epic))).toBe(true);
    expect(featured(5)).toEqual(featured(EXPEDITION.weekMs - 1));
  });
});

describe('Moonstones and Essence', () => {
  it('first clears pay once; boss kills pay for the first few per difficulty each day', () => {
    let st = sandboxState(0);
    st = bossMoonstones(st, 'novice', true, 1000).state;
    expect(st.banners.moonstones).toBe(MOONSTONES.firstClear.novice + MOONSTONES.dailyBoss.novice);
    for (let i = 1; i < MOONSTONES.dailyBossKills; i++) {
      const o = bossMoonstones(st, 'novice', false, 1500);
      expect(o.gained).toBe(MOONSTONES.dailyBoss.novice);
      st = o.state;
    }
    const again = bossMoonstones(st, 'novice', false, 2000);
    expect(again.gained).toBe(0);
    expect(bossMoonstones(st, 'veteran', false, 2000).gained).toBe(MOONSTONES.dailyBoss.veteran);
    expect(bossMoonstones(again.state, 'novice', false, MOONSTONES.dayMs + 5).gained).toBe(MOONSTONES.dailyBoss.novice);
  });

  it('a released duplicate pays Essence, which buys Attunement', () => {
    let st = sandboxState(0);
    const benched = st.roster.find((c) => !st.party.some((p) => p.uid === c.uid))!;
    expect(releaseEssence(st, benched)).toBe(0);
    const twin = { ...benched, uid: 'twin' };
    st = { ...st, roster: [...st.roster, twin] };
    const essence = releaseEssence(st, twin);
    expect(essence).toBeGreaterThan(0);
    st = release(st, 'twin') as GameState;
    expect(st.banners.essence).toBe(essence);
    st = { ...st, banners: { ...st.banners, essence: 100 } };
    const after = attuneWithEssence(st, benched.uid) as GameState;
    expect(after.roster.find((c) => c.uid === benched.uid)!.attune).toBe((benched.attune ?? 0) + 1);
    expect(after.banners.essence).toBeLessThan(100);
  });
});
