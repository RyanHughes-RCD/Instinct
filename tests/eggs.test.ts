import { describe, expect, it } from 'vitest';
import { EGG_TIERS, HATCH_RARITY_PCT, HATCH_RARITY_SHARE, WILD_BIOMES } from '../src/data/wild';
import { blueprint } from '../src/data/registry';
import { addEggs, hatchLevel } from '../src/game/den';
import { eggHidden, rollWild } from '../src/game/wild';
import { sandboxState } from '../src/game/dev';

const T0 = Date.UTC(2026, 0, 5, 9);
// The scouting pool: every wild species, so every tier is present.
const POOL = [...new Set(Object.values(WILD_BIOMES).flat())].sort();
const rolls = (n: number) => Array.from({ length: n }, (_, i) => rollWild({ rng: 1000 + i }, POOL, 5, 'scout')!);

describe('dual-rarity eggs', () => {
  it('every wild egg drops with an egg rarity and a hatch rarity', () => {
    for (const e of rolls(200)) {
      expect(EGG_TIERS).toContain(e.eggRarity);
      expect(EGG_TIERS).toContain(e.hatchRarity);
    }
  });

  it('any creature tier can come from any egg rarity, skewed by the egg', () => {
    const eggs = rolls(4000);
    const share = (egg: string, tier: string) => {
      const of = eggs.filter((e) => e.eggRarity === egg);
      return of.filter((e) => blueprint(e.speciesId).rarity === tier).length / of.length;
    };
    for (const egg of EGG_TIERS) for (const tier of EGG_TIERS) expect(share(egg, tier)).toBeGreaterThan(0);
    expect(share('epic', 'epic')).toBeGreaterThan(share('rare', 'epic'));
    expect(share('rare', 'epic')).toBeGreaterThan(share('common', 'epic'));
    expect(share('common', 'common')).toBeGreaterThan(share('epic', 'common'));
  });

  it('the hatch rarity sets the hatch level, averaging the old 70%', () => {
    const mean = EGG_TIERS.reduce((a, t) => a + HATCH_RARITY_PCT[t] * HATCH_RARITY_SHARE[t], 0) / 100;
    expect(mean).toBeCloseTo(0.7);
    const st = { ...sandboxState(T0) };
    const top = [...st.roster].map((c) => c.level).sort((a, b) => b - a).slice(0, 5);
    const avg = top.reduce((a, b) => a + b, 0) / top.length;
    for (const t of EGG_TIERS) expect(hatchLevel(st, { level: 1, hatchRarity: t })).toBe(Math.max(1, Math.floor(avg * HATCH_RARITY_SHARE[t])));
    expect(hatchLevel(st, { level: 1, hatchRarity: 'epic' })).toBeGreaterThan(hatchLevel(st, { level: 1, hatchRarity: 'common' }));
    // Eggs from older saves keep the flat 70%.
    expect(hatchLevel(st, { level: 1 })).toBe(Math.max(1, Math.floor(avg * 0.7)));
  });

  it('a biome missing a tier still drops eggs of every rarity', () => {
    const eggs = Array.from({ length: 300 }, (_, i) => rollWild({ rng: i }, WILD_BIOMES.swarm, 5, 'swarm')!);
    expect(eggs.every((e) => blueprint(e.speciesId).rarity !== 'epic')).toBe(true);
    expect(new Set(eggs.map((e) => e.eggRarity)).size).toBe(3);
  });

  it('a wild egg hides its creature until it hatches', () => {
    const st = sandboxState(T0);
    const egg = rolls(1)[0];
    expect(eggHidden(egg)).toBe(true);
    const fresh = { ...st, bestiary: {} };
    expect(addEggs(fresh, [egg], T0).state.bestiary[egg.speciesId]).toBeUndefined();
    expect(eggHidden({ from: 'banner' })).toBe(false);
  });
});
