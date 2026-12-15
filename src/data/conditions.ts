import type { ConditionId } from './types';

export type ConditionDef = {
  id: ConditionId;
  label: string;
  param?: 'percent' | 'count' | 'status' | 'signal' | 'turns';
  range?: [number, number];
  step?: number;
  /** Unlock stage (see unlocks.ts). */
  stage: number;
};

export const CONDITIONS: ConditionDef[] = [
  { id: 'always', label: 'Always', stage: 1 },
  { id: 'self_hp_below', label: 'My HP < X%', param: 'percent', range: [10, 90], step: 5, stage: 1 },
  { id: 'self_sp_at_least', label: 'My SP ≥ N', param: 'count', range: [1, 10], step: 1, stage: 1 },
  { id: 'ally_hp_below', label: "Any ally's HP < X%", param: 'percent', range: [10, 90], step: 10, stage: 2 },
  { id: 'first_turn', label: "It's my first turn", stage: 2 },
  { id: 'enemy_hp_below', label: "Any enemy's HP < X%", param: 'percent', range: [10, 90], step: 10, stage: 3 },
  { id: 'ally_fainted', label: 'An ally has fainted', stage: 3 },
  { id: 'enemy_has_status', label: 'An enemy has status S', param: 'status', stage: 4 },
  { id: 'ally_has_status', label: 'An ally has status S', param: 'status', stage: 4 },
  { id: 'self_no_status', label: "I don't have status S", param: 'status', stage: 5 },
  { id: 'turn_multiple', label: 'My turn number is a multiple of N', param: 'turns', range: [2, 5], step: 1, stage: 5 },
  { id: 'heard_signal', label: 'Signal S was emitted since my last turn', param: 'signal', stage: 6 },
  { id: 'enemy_charging', label: 'An enemy is Charging', stage: 7 },
  { id: 'boss_present', label: 'A boss is in the fight', stage: 7 },
  { id: 'sunder_at_least', label: 'Another ally (not me) has N+ Sunder stacks', param: 'count', range: [1, 5], step: 1, stage: 7 },
  { id: 'enemies_at_least', label: 'N or more enemies standing', param: 'count', range: [1, 5], step: 1, stage: 8 },
  { id: 'enemies_in_row', label: 'N or more enemies share a row', param: 'count', range: [2, 4], step: 1, stage: 8 },
];
