// Fixed practice fights for M2 (before expeditions exist).

import { BOSS_HABITS } from './bosses';
import type { CreatureInstance, Habit } from './types';

export type PracticeFight = {
  id: string;
  name: string;
  hint: string;
  seed: number;
  enemies: CreatureInstance[];
};

const LEVEL = 12;
const hit = (action: string, target: Habit['target'] = 'nearest_enemy'): Habit[] => [
  { condition: 'always', target, action, enabled: true },
];

export const PRACTICE_FIGHTS: PracticeFight[] = [
  {
    id: 'brute_pair',
    name: 'Brute pair',
    hint: 'Two heavy hitters up front. A sturdy Front row and a healer win this.',
    seed: 101,
    enemies: [
      // Two levels up since M8 made auto-attacks stronger, so the default layout still loses.
      { uid: 'e-brute-1', speciesId: 'highland_brute', level: LEVEL + 2, cell: { row: 0, col: 0 }, habits: hit('brute_smash') },
      { uid: 'e-brute-2', speciesId: 'highland_brute', level: LEVEL + 2, cell: { row: 0, col: 2 }, habits: hit('brute_smash') },
    ],
  },
  {
    id: 'backline_casters',
    name: 'Backline casters',
    hint: 'A brute guards two fragile casters in the Back row. Ranged or Skirmisher damage reaches them.',
    seed: 202,
    enemies: [
      { uid: 'e-brute', speciesId: 'highland_brute', level: LEVEL, cell: { row: 0, col: 1 }, habits: hit('brute_smash') },
      { uid: 'e-acolyte-1', speciesId: 'star_acolyte', level: LEVEL, cell: { row: 2, col: 0 }, habits: hit('star_bolt', 'lowest_hp_enemy') },
      { uid: 'e-acolyte-2', speciesId: 'star_acolyte', level: LEVEL, cell: { row: 2, col: 2 }, habits: hit('star_bolt', 'lowest_hp_enemy') },
    ],
  },
  {
    id: 'behemoth',
    name: 'Ironhide Behemoth',
    hint: 'Each hit adds Sunder to its target. Two tanks need the habit: sunder_at_least 3 → boss → Taunt.',
    seed: 20261213,
    enemies: [
      { uid: 'e-behemoth', speciesId: 'ironhide_behemoth', level: LEVEL, cell: { row: 0, col: 0 }, habits: BOSS_HABITS.ironhide_behemoth },
    ],
  },
];

/** The training dummy party used by the Habit Editor's Test button. */
export const DUMMY_PARTY: CreatureInstance[] = [
  { uid: 'e-dummy-1', speciesId: 'training_dummy', level: LEVEL, cell: { row: 0, col: 0 }, habits: hit('dummy_swat') },
  { uid: 'e-dummy-2', speciesId: 'training_dummy', level: LEVEL, cell: { row: 0, col: 2 }, habits: hit('dummy_swat') },
];
export const DUMMY_SEED = 7;
export const DUMMY_TICKS = 120;
