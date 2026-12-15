// M10 acceptance: a fresh save can afford its first 10-pull in about a week of
// normal play (two 30-minute sessions a day), and not in the first few days.
import { describe, expect, it } from 'vitest';
import { PULL_COST } from '../src/data/banners';
import { STARTERS } from '../src/data/onboarding';
import { weekPlay } from './economyKit';

describe('Moonstone economy', () => {
  for (const starter of STARTERS) {
    it(`${starter}: first 10-pull affordable on day 5–8, not before day 4`, () => {
      const { days } = weekPlay(starter, 8);
      const first = days.find((d) => d.earned >= PULL_COST.ten)?.day;
      expect(first, JSON.stringify(days)).toBeDefined();
      expect(first!).toBeGreaterThanOrEqual(4);
      expect(first!).toBeLessThanOrEqual(8);
    }, 60_000);
  }
});
