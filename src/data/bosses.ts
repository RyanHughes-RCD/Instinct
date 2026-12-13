import type { SpeciesDef } from './types';

// Bosses use the same shape as species so the simulator treats them uniformly.
// Their habits come from the CreatureInstance like any other creature; the
// default habit list for each boss is in BOSS_HABITS.

export const BOSSES: SpeciesDef[] = [
  {
    id: 'ironhide_behemoth', name: 'Ironhide Behemoth', family: 'boss', element: 'stone', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    size: { rows: 2, cols: 2 },
    moves: ['crushing_blow'],
    stats: { hp: 300, atk: 20, mag: 6, def: 14, spd: 11 },
    mechanics: [{ type: 'sunder_on_hit', stacks: 1 }],
  },
  {
    id: 'starwyrm_oracle', name: 'Starwyrm Oracle', family: 'boss', element: 'radiant', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    moves: ['star_lance', 'cataclysm'],
    stats: { hp: 260, atk: 6, mag: 16, def: 8, spd: 10 },
    mechanics: [],
  },
  {
    id: 'archskull', name: 'Archskull', family: 'boss', element: 'bone', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    moves: ['grave_touch'],
    stats: { hp: 320, atk: 6, mag: 16, def: 10, spd: 10 },
    mechanics: [{ type: 'doom_lowest_every', turns: 4, doomTurns: 3 }],
  },
];

export const BOSS_HABITS: Record<string, import('./types').Habit[]> = {
  ironhide_behemoth: [
    { condition: 'always', target: 'nearest_enemy', action: 'crushing_blow', enabled: true },
  ],
  starwyrm_oracle: [
    { condition: 'turn_multiple', param: 4, target: 'nearest_enemy', action: 'cataclysm', enabled: true },
    { condition: 'always', target: 'lowest_hp_enemy', action: 'star_lance', enabled: true },
  ],
  archskull: [
    { condition: 'always', target: 'lowest_hp_enemy', action: 'grave_touch', enabled: true },
  ],
};
