import { describe, expect, it } from 'vitest';
import {
  byNearestColumn, colDistance, coversRow, expandShape, frontmostRow, isAdjacent, isCellFree, meleeReachable, rearmostRow,
  type Footprint,
} from '../src/sim/grid';

const at = (row: number, col: number, rows = 1, cols = 1): Footprint & { n: string } => ({
  cell: { row, col }, size: { rows, cols }, n: `${row},${col}`,
});

describe('grid', () => {
  it('melee reaches only the frontmost occupied row', () => {
    const list = [at(1, 0), at(1, 2), at(2, 1)];
    expect(frontmostRow(list)).toBe(1);
    expect(meleeReachable(list, false).map((f) => f.n)).toEqual(['1,0', '1,2']);
    expect(meleeReachable(list, true)).toHaveLength(3);
  });

  it('prefers the same column, then the nearest', () => {
    const me = at(0, 2);
    const list = [at(0, 0), at(0, 1)];
    expect(byNearestColumn(me, list)[0].n).toBe('0,1');
  });

  it('large creatures count as being in every row and column they cover', () => {
    const boss = at(0, 0, 2, 2);
    expect(coversRow(boss, 0)).toBe(true);
    expect(coversRow(boss, 1)).toBe(true);
    expect(coversRow(boss, 2)).toBe(false);
    expect(rearmostRow([boss])).toBe(1);
    expect(colDistance(at(0, 1), boss)).toBe(0);
    expect(isCellFree(1, 1, [boss], 3)).toBe(false);
    expect(isCellFree(2, 1, [boss], 3)).toBe(true);
  });

  it('adjacency is orthogonal only', () => {
    expect(isAdjacent(at(0, 0), at(0, 1))).toBe(true);
    expect(isAdjacent(at(0, 0), at(1, 1))).toBe(false);
    expect(isAdjacent(at(2, 1), at(0, 0, 2, 2))).toBe(true);
  });

  it('expands area shapes', () => {
    const pool = [at(0, 0), at(0, 1), at(0, 2), at(1, 1), at(2, 1), at(2, 2)];
    const center = pool[3];
    expect(expandShape(pool[1], 'row', pool)).toHaveLength(3);
    expect(expandShape(center, 'column', pool).map((f) => f.n)).toEqual(['0,1', '1,1', '2,1']);
    expect(expandShape(center, 'splash', pool).map((f) => f.n).sort()).toEqual(['0,1', '1,1', '2,1']);
    expect(expandShape(pool[0], 'splash', pool).map((f) => f.n).sort()).toEqual(['0,0', '0,1']);
    expect(expandShape(center, 'all', pool)).toHaveLength(6);
    expect(expandShape(center, 'single', pool)).toEqual([center]);
  });

  it('respects grid width for free cells', () => {
    expect(isCellFree(0, 3, [], 3)).toBe(false);
    expect(isCellFree(0, 3, [], 4)).toBe(true);
  });
});
