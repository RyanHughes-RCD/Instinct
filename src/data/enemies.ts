import type { SpeciesDef } from './types';

// Non-boss enemies used by practice fights (M2). Biome enemies arrive in M3.
// Enemies use role 'boss' (no player sub-role passives) without the isBoss flag.

export const ENEMIES: SpeciesDef[] = [
  {
    id: 'training_dummy', name: 'Training Dummy', family: 'boss', element: 'neutral', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal',
    moves: ['dummy_swat'],
    stats: { hp: 260, atk: 6, mag: 6, def: 8, spd: 6 },
  },
  {
    id: 'highland_brute', name: 'Highland Brute', family: 'boss', element: 'stone', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal',
    moves: ['brute_smash'],
    stats: { hp: 150, atk: 24, mag: 6, def: 10, spd: 8 },
  },
  {
    id: 'star_acolyte', name: 'Star Acolyte', family: 'boss', element: 'radiant', role: 'boss', subRole: 'boss',
    rarity: 'boss', slotCap: 6, temperament: 'loyal',
    moves: ['star_bolt'],
    stats: { hp: 50, atk: 5, mag: 15, def: 5, spd: 10 },
  },
];
