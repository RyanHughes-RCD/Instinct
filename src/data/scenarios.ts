// Fixed debug and test scenarios built only from data.

import { BOSS_HABITS } from './bosses';
import type { CreatureInstance, Habit } from './types';

const LEVEL = 12;

const tankSwap: Habit = { condition: 'sunder_at_least', param: 3, target: 'boss', action: 'taunt', enabled: true };

/** Ironhide Behemoth vs a 2-tank party (Cragling + Bramblehorn) with a Sporeling healer. */
export function behemothScenario(withTankSwap: boolean): { player: CreatureInstance[]; enemy: CreatureInstance[] } {
  const swap = withTankSwap ? [tankSwap] : [];
  const player: CreatureInstance[] = [
    {
      uid: 'p-cragling', speciesId: 'cragling', level: LEVEL, cell: { row: 0, col: 0 },
      habits: [...swap],
    },
    {
      uid: 'p-bramblehorn', speciesId: 'bramblehorn', level: LEVEL, cell: { row: 0, col: 1 },
      habits: [...swap, { condition: 'always', target: 'nearest_enemy', action: 'horn_jab', enabled: true }],
    },
    {
      uid: 'p-sporeling', speciesId: 'sporeling', level: LEVEL, cell: { row: 2, col: 1 },
      habits: [
        { condition: 'ally_hp_below', param: 80, target: 'lowest_hp_ally', action: 'mend', enabled: true },
        { condition: 'always', target: 'lowest_hp_enemy', action: 'spore_cloud', enabled: true },
      ],
    },
  ];
  const enemy: CreatureInstance[] = [
    { uid: 'e-behemoth', speciesId: 'ironhide_behemoth', level: LEVEL, cell: { row: 0, col: 0 }, habits: BOSS_HABITS.ironhide_behemoth },
  ];
  return { player, enemy };
}

export const BEHEMOTH_SEED = 20261213;
