// M6 balance pass: the targets every difficulty must keep (DECISIONS.md, Milestone 6).
// The full report is `npm run balance`.
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, LEVEL_POINTS, MVP_TYPES, NOVICE_STARTERS, measure, teamFor } from './balanceKit';

const N = 8;

function rate(type: (typeof MVP_TYPES)[number], diff: (typeof DIFFICULTIES)[number]['id'], level: number, opts: Parameters<typeof teamFor>[3] = {}): number {
  const starters = diff === 'novice' && !opts.stage ? NOVICE_STARTERS : [undefined];
  const total = starters.reduce((a, starter) => a + measure(type, diff, teamFor(type, diff, level, { ...opts, starter }), N).clears, 0);
  return total / (N * starters.length);
}

describe('balance across difficulties', () => {
  for (const d of DIFFICULTIES) {
    it(`${d.name}: levelling up wins; the low end is a challenge; every type is beatable`, () => {
      const lv = LEVEL_POINTS(d.id);
      const low = MVP_TYPES.map((t) => rate(t, d.id, lv.low));
      const high = MVP_TYPES.map((t) => rate(t, d.id, lv.high));
      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      expect(avg(low), 'average clear rate at the bottom of the band').toBeLessThanOrEqual(0.6);
      expect(avg(high), 'more levels clear more').toBeGreaterThan(avg(low));
      // With the recommended team at the top of the band, every type is clearable
      // (Novice is played with the starting pair, so its bar is lower).
      for (const [i, t] of MVP_TYPES.entries()) expect(high[i], `${t} at level ${lv.high}`).toBeGreaterThanOrEqual(d.id === 'novice' ? 0.25 : 0.6);
    });
  }

  it('M8: saving spellpower for the boss beats spending it on every fight', () => {
    let save = 0, greedy = 0, greedyReach = 0, runs = 0;
    for (const t of MVP_TYPES) {
      const a = measure(t, 'heroic', teamFor(t, 'heroic', 19, { stage: 8 }), N);
      const g = measure(t, 'heroic', teamFor(t, 'heroic', 19, { stage: 8, greedy: true }), N);
      save += a.clears;
      greedy += g.clears;
      greedyReach += g.bossReached;
      runs += N;
    }
    expect(save / runs, 'the saving team clears').toBeGreaterThanOrEqual(0.85);
    expect(greedy / runs, 'the greedy team mostly fails').toBeLessThanOrEqual(0.5);
    expect(greedyReach / runs, 'it still reaches the boss: the boss is where it runs dry').toBeGreaterThanOrEqual(0.75);
  });

  it('boss answers matter: Cleanse for the Archskull, Interrupt for the Starwyrm Oracle', () => {
    expect(rate('undead', 'heroic', 19, { stage: 8 })).toBeGreaterThanOrEqual(0.75);
    expect(rate('undead', 'heroic', 19, { stage: 8, answers: false })).toBeLessThanOrEqual(0.25);
    expect(rate('arcanists', 'mythic', 27, { stage: 8 })).toBeGreaterThanOrEqual(0.75);
    expect(rate('arcanists', 'mythic', 27, { stage: 8, answers: false })).toBeLessThanOrEqual(0.25);
  });
});
