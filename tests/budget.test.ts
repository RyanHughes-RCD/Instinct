import { describe, expect, it } from 'vitest';
import { MOVES } from '../src/data/moves';
import { SUB_ROLES } from '../src/data/roles';
import { SPECIES } from '../src/data/species';

/** DESIGN.md: HP/5 + ATK_or_MAG + DEF + 2×SPD ≈ 64 − 2×slotCap. */
export function budget(s: { hp: number; atk: number; mag: number; def: number; spd: number }): number {
  return s.hp / 5 + Math.max(s.atk, s.mag) + s.def + 2 * s.spd;
}
export function target(slotCap: number): number {
  return 64 - 2 * slotCap;
}

describe('species budget', () => {
  it('ships the 16 MVP species plus the 16 from M7, with unique ids', () => {
    expect(SPECIES).toHaveLength(32);
    expect(new Set(SPECIES.map((s) => s.id)).size).toBe(32);
  });

  for (const sp of SPECIES) {
    it(`${sp.name} is within 10% of the stat-vs-slot budget`, () => {
      const b = budget(sp.stats);
      const t = target(sp.slotCap);
      const off = Math.abs(b - t) / t;
      expect(off, `${sp.name}: budget ${b.toFixed(1)} vs target ${t}`).toBeLessThanOrEqual(0.1);
    });

    it(`${sp.name} has a slot cap inside its sub-role range and valid moves`, () => {
      const role = SUB_ROLES.find((r) => r.id === sp.subRole)!;
      expect(sp.slotCap).toBeGreaterThanOrEqual(role.slotRange[0]);
      expect(sp.slotCap).toBeLessThanOrEqual(role.slotRange[1]);
      for (const m of sp.moves) expect(MOVES.some((x) => x.id === m), m).toBe(true);
    });

    it(`${sp.name}'s off-stat is at most 60% of its attack stat`, () => {
      const hi = Math.max(sp.stats.atk, sp.stats.mag);
      const lo = Math.min(sp.stats.atk, sp.stats.mag);
      expect(lo).toBeLessThanOrEqual(hi * 0.6);
    });
  }

  it('sub-role baselines themselves pass the budget at their max slot count', () => {
    for (const r of SUB_ROLES) {
      const off = Math.abs(budget(r.baseline) - target(r.slotRange[1])) / target(r.slotRange[1]);
      expect(off, r.id).toBeLessThanOrEqual(0.1);
    }
  });
});
