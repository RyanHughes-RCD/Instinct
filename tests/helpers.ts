import type { CreatureInstance, Habit } from '../src/data/types';

export function mk(uid: string, speciesId: string, row: number, col: number, habits: Habit[] = [], level = 10): CreatureInstance {
  return { uid, speciesId, level, cell: { row, col }, habits };
}

export function h(condition: Habit['condition'], target: Habit['target'], action: string, param?: number | string): Habit {
  return { condition, target, action, param, enabled: true };
}
