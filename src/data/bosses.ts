import type { Habit, SpeciesDef } from './types';

// Bosses use the same shape as species so the simulator treats them uniformly.
// `aiHabits` is each boss's default habit list; `heroicMechanics` is the second
// mechanic it gains at Heroic and Mythic, borrowed from another enemy type.

const always = (target: Habit['target'], action: string): Habit => ({ condition: 'always', target, action, enabled: true });

export const BOSSES: SpeciesDef[] = [
  {
    id: 'ironhide_behemoth', name: 'Ironhide Behemoth', family: 'boss', element: 'stone', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    size: { rows: 2, cols: 2 },
    moves: ['crushing_blow'],
    stats: { hp: 300, atk: 20, mag: 6, def: 14, spd: 11 },
    mechanics: [{ type: 'sunder_on_hit', stacks: 1 }],
    heroicMechanics: [{ type: 'silence_party_on_turn', turn: 6, silenceTurns: 2 }],
    aiHabits: [always('nearest_enemy', 'crushing_blow')],
  },
  {
    id: 'broodmother', name: 'Broodmother', family: 'boss', element: 'moss', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    size: { rows: 1, cols: 2 },
    moves: ['brood_spit'],
    stats: { hp: 200, atk: 6, mag: 13, def: 10, spd: 8 },
    mechanics: [{ type: 'spawn', every: 3, speciesId: 'broodling', count: 3, row: 0 }],
    heroicMechanics: [{ type: 'sunder_on_hit', stacks: 1 }],
    aiHabits: [always('enemy_frontline', 'brood_spit')],
  },
  {
    id: 'starwyrm_oracle', name: 'Starwyrm Oracle', family: 'boss', element: 'radiant', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    moves: ['star_lance', 'cataclysm'],
    stats: { hp: 200, atk: 6, mag: 16, def: 8, spd: 10 },
    mechanics: [],
    heroicMechanics: [{ type: 'doom_lowest_every', turns: 5, doomTurns: 3 }],
    aiHabits: [
      { condition: 'turn_multiple', param: 4, target: 'nearest_enemy', action: 'cataclysm', enabled: true },
      always('lowest_hp_enemy', 'star_lance'),
    ],
  },
  {
    id: 'archskull', name: 'Archskull', family: 'boss', element: 'bone', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    moves: ['grave_touch'],
    stats: { hp: 320, atk: 6, mag: 16, def: 10, spd: 10 },
    mechanics: [{ type: 'doom_lowest_every', turns: 4, doomTurns: 3 }],
    heroicMechanics: [{ type: 'spawn', every: 4, speciesId: 'bone_rat', count: 2, row: 0 }],
    aiHabits: [always('lowest_hp_enemy', 'grave_touch')],
  },
  // Post-MVP bosses: in the data model, not yet on the Map.
  {
    id: 'bastion_engine', name: 'Bastion Engine', family: 'boss', element: 'stone', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    size: { rows: 2, cols: 2 },
    moves: ['piston_strike'],
    stats: { hp: 380, atk: 16, mag: 6, def: 16, spd: 7 },
    mechanics: [{ type: 'exposed_cycle', every: 5, exposedTurns: 2, shield: 150 }],
    aiHabits: [always('nearest_enemy', 'piston_strike')],
  },
  {
    id: 'the_tangler', name: 'The Tangler', family: 'boss', element: 'moss', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal', isBoss: true,
    moves: ['tangle_lash'],
    stats: { hp: 260, atk: 6, mag: 15, def: 9, spd: 11 },
    mechanics: [{ type: 'swap_habits', turns: [2, 5] }],
    aiHabits: [always('lowest_hp_enemy', 'tangle_lash')],
  },
];

/** Default habit lists by boss id (kept for older callers). */
export const BOSS_HABITS: Record<string, Habit[]> = Object.fromEntries(BOSSES.map((b) => [b.id, b.aiHabits ?? []]));
