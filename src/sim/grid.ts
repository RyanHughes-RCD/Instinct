// Cell math for the battle grids. Row 0 is Front, row 2 is Back.
// Both sides use the same column numbering so "same column" means facing.

import type { Cell, Shape } from '../data/types';

export const ROWS = 3;

export type Footprint = { cell: Cell; size: { rows: number; cols: number } };

export function rowsOf(f: Footprint): number[] {
  const out: number[] = [];
  for (let r = 0; r < f.size.rows; r++) out.push(f.cell.row + r);
  return out;
}

export function colsOf(f: Footprint): number[] {
  const out: number[] = [];
  for (let c = 0; c < f.size.cols; c++) out.push(f.cell.col + c);
  return out;
}

export function coversRow(f: Footprint, row: number): boolean {
  return row >= f.cell.row && row < f.cell.row + f.size.rows;
}

export function coversCol(f: Footprint, col: number): boolean {
  return col >= f.cell.col && col < f.cell.col + f.size.cols;
}

export function occupies(f: Footprint, row: number, col: number): boolean {
  return coversRow(f, row) && coversCol(f, col);
}

/** Front-most row a creature covers (large creatures count as being in every row they cover). */
export function frontRow(f: Footprint): number {
  return f.cell.row;
}

export function backRow(f: Footprint): number {
  return f.cell.row + f.size.rows - 1;
}

/** Smallest column distance between two footprints. */
export function colDistance(a: Footprint, b: Footprint): number {
  let best = Infinity;
  for (const ca of colsOf(a)) for (const cb of colsOf(b)) best = Math.min(best, Math.abs(ca - cb));
  return best;
}

/** Orthogonal adjacency between two footprints on the same side. */
export function isAdjacent(a: Footprint, b: Footprint): boolean {
  for (const ra of rowsOf(a))
    for (const ca of colsOf(a))
      for (const rb of rowsOf(b))
        for (const cb of colsOf(b))
          if (Math.abs(ra - rb) + Math.abs(ca - cb) === 1) return true;
  return false;
}

export function frontmostRow<T extends Footprint>(list: T[]): number {
  let r = Infinity;
  for (const f of list) r = Math.min(r, frontRow(f));
  return r;
}

export function rearmostRow<T extends Footprint>(list: T[]): number {
  let r = -Infinity;
  for (const f of list) r = Math.max(r, backRow(f));
  return r;
}

/** Sort by column closeness to `from`, then front row, then leftmost; stable for ties. */
export function byNearestColumn<T extends Footprint>(from: Footprint, list: T[]): T[] {
  return [...list].sort(
    (a, b) => colDistance(from, a) - colDistance(from, b) || frontRow(a) - frontRow(b) || a.cell.col - b.cell.col,
  );
}

/** Melee reach: the enemy's frontmost occupied row, unless the attacker reaches any row. */
export function meleeReachable<T extends Footprint>(enemies: T[], reachAny: boolean): T[] {
  if (reachAny || enemies.length === 0) return enemies;
  const r = frontmostRow(enemies);
  return enemies.filter((e) => coversRow(e, r));
}

/** Everyone hit by a move of `shape` aimed at `primary`, drawn from `pool` (same side as primary). */
export function expandShape<T extends Footprint>(primary: T, shape: Shape, pool: T[]): T[] {
  switch (shape) {
    case 'single':
      return [primary];
    case 'row': {
      const r = frontRow(primary);
      return pool.filter((p) => coversRow(p, r));
    }
    case 'column': {
      const c = primary.cell.col;
      return pool.filter((p) => coversCol(p, c));
    }
    case 'splash': {
      const cells: Cell[] = [];
      for (const r of rowsOf(primary))
        for (const c of colsOf(primary)) {
          cells.push({ row: r, col: c }, { row: r - 1, col: c }, { row: r + 1, col: c }, { row: r, col: c - 1 }, { row: r, col: c + 1 });
        }
      return pool.filter((p) => p === primary || cells.some((cl) => occupies(p, cl.row, cl.col)));
    }
    case 'all':
      return [...pool];
  }
}

export function isCellFree<T extends Footprint>(row: number, col: number, list: T[], cols: number): boolean {
  if (row < 0 || row >= ROWS || col < 0 || col >= cols) return false;
  return !list.some((f) => occupies(f, row, col));
}
