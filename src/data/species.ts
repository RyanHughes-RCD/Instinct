import type { SpeciesDef } from './types';

// The 16 MVP species. Stats are level-1 values. Each must pass the
// stat-vs-slot budget (tests/budget.test.ts):
//   HP/5 + max(ATK, MAG) + DEF + 2×SPD ≈ 64 − 2×slotCap (within 10%).

export const SPECIES: SpeciesDef[] = [
  {
    id: 'cragling', name: 'Cragling', family: 'golemforged', element: 'stone', role: 'tank', subRole: 'bulwark',
    rarity: 'common', slotCap: 2, temperament: 'stubborn',
    instinct: { condition: 'first_turn', target: 'self', action: 'guard', enabled: true },
    moves: ['rock_slam', 'harden'],
    stats: { hp: 125, atk: 8, mag: 4, def: 16, spd: 6 },
  },
  {
    id: 'bramblehorn', name: 'Bramblehorn', family: 'wildfang', element: 'moss', role: 'tank', subRole: 'brawler',
    rarity: 'common', slotCap: 3, temperament: 'loyal',
    moves: ['horn_jab', 'thorn_hide'],
    stats: { hp: 105, atk: 12, mag: 6, def: 12, spd: 7 },
  },
  {
    id: 'ossuary_hound', name: 'Ossuary Hound', family: 'bonebound', element: 'bone', role: 'tank', subRole: 'warden',
    rarity: 'rare', slotCap: 3, temperament: 'loyal',
    moves: ['bone_bite', 'marrow_ward'],
    stats: { hp: 90, atk: 10, mag: 6, def: 13, spd: 8 },
  },
  {
    id: 'pyrrhox', name: 'Pyrrhox', family: 'wildfang', element: 'ember', role: 'damage', subRole: 'striker',
    rarity: 'rare', slotCap: 2, temperament: 'stubborn',
    instinct: { condition: 'ally_fainted', target: 'nearest_enemy', action: 'blaze_rush', enabled: true },
    moves: ['blaze_rush', 'claw'],
    stats: { hp: 75, atk: 19, mag: 8, def: 8, spd: 9 },
  },
  {
    id: 'riptusk', name: 'Riptusk', family: 'deepborn', element: 'tide', role: 'damage', subRole: 'striker',
    rarity: 'common', slotCap: 3, temperament: 'curious',
    moves: ['gore', 'undertow'],
    stats: { hp: 72, atk: 18, mag: 8, def: 8, spd: 9 },
  },
  {
    id: 'mimicrate', name: 'Mimicrate', family: 'oddities', element: 'stone', role: 'damage', subRole: 'striker',
    rarity: 'epic', slotCap: 3, temperament: 'curious', mind: 'mimic',
    moves: ['chomp', 'lure_snap'],
    stats: { hp: 70, atk: 17, mag: 8, def: 10, spd: 8 },
  },
  {
    id: 'emberwyrm', name: 'Emberwyrm', family: 'wyrmkin', element: 'ember', role: 'damage', subRole: 'caster',
    rarity: 'rare', slotCap: 4, temperament: 'loyal',
    moves: ['flame_spit', 'inferno'],
    stats: { hp: 55, atk: 7, mag: 19, def: 5, spd: 10 },
  },
  {
    id: 'grimskull', name: 'Grimskull', family: 'bonebound', element: 'bone', role: 'damage', subRole: 'caster',
    rarity: 'rare', slotCap: 3, temperament: 'stubborn',
    moves: ['hex_bolt', 'soul_flare'],
    stats: { hp: 58, atk: 7, mag: 20, def: 6, spd: 10 },
  },
  {
    id: 'mantiss', name: 'Mantiss', family: 'chitin', element: 'moss', role: 'damage', subRole: 'skirmisher',
    rarity: 'rare', slotCap: 5, temperament: 'curious',
    moves: ['scythe_dash', 'backline_pounce'],
    stats: { hp: 50, atk: 14, mag: 5, def: 5, spd: 13 },
  },
  {
    id: 'cindermite', name: 'Cindermite', family: 'chitin', element: 'ember', role: 'damage', subRole: 'skirmisher',
    rarity: 'common', slotCap: 4, temperament: 'curious',
    moves: ['singe', 'spark'],
    stats: { hp: 52, atk: 6, mag: 14, def: 5, spd: 14 },
  },
  {
    id: 'sporeling', name: 'Sporeling', family: 'mycelial', element: 'moss', role: 'support', subRole: 'mender',
    rarity: 'common', slotCap: 4, temperament: 'loyal',
    moves: ['mend', 'spore_cloud'],
    stats: { hp: 62, atk: 6, mag: 14, def: 7, spd: 10 },
  },
  {
    id: 'driplet', name: 'Driplet', family: 'elemental', element: 'tide', role: 'support', subRole: 'mender',
    rarity: 'common', slotCap: 3, temperament: 'loyal',
    moves: ['bubble', 'soothing_splash'],
    stats: { hp: 65, atk: 6, mag: 15, def: 8, spd: 10 },
  },
  {
    id: 'thornvine', name: 'Thornvine', family: 'mycelial', element: 'moss', role: 'support', subRole: 'hexer',
    rarity: 'rare', slotCap: 4, temperament: 'curious',
    moves: ['root_snare', 'lash'],
    stats: { hp: 52, atk: 6, mag: 13, def: 6, spd: 12 },
  },
  {
    id: 'hushfin', name: 'Hushfin', family: 'deepborn', element: 'tide', role: 'support', subRole: 'hexer',
    rarity: 'epic', slotCap: 5, temperament: 'loyal', mind: 'reader',
    moves: ['mute_wave', 'ink_cloud'],
    stats: { hp: 50, atk: 5, mag: 12, def: 6, spd: 12 },
  },
  {
    id: 'wispwick', name: 'Wispwick', family: 'fae', element: 'ember', role: 'support', subRole: 'tactician',
    rarity: 'rare', slotCap: 6, temperament: 'loyal',
    moves: ['flicker', 'lantern_call'],
    stats: { hp: 40, atk: 4, mag: 9, def: 5, spd: 16 },
  },
  {
    id: 'echobat', name: 'Echobat', family: 'wildfang', element: 'stone', role: 'support', subRole: 'tactician',
    rarity: 'epic', slotCap: 6, temperament: 'loyal', mind: 'echo',
    moves: ['screech', 'rally_cry'],
    stats: { hp: 42, atk: 4, mag: 8, def: 5, spd: 15 },
  },
];
