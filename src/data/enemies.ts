import type { Habit, SpeciesDef } from './types';

// Non-boss enemies. They use role 'boss' (no player sub-role passives) without
// the isBoss flag. Each has its own default habits in `aiHabits`.

const always = (target: Habit['target'], action: string): Habit => ({ condition: 'always', target, action, enabled: true });

function enemy(
  id: string, name: string, element: SpeciesDef['element'], stats: SpeciesDef['stats'], moves: string[],
  aiHabits: Habit[], mechanics: SpeciesDef['mechanics'] = [],
): SpeciesDef {
  return {
    id, name, family: 'boss', element, role: 'boss', subRole: 'boss', rarity: 'boss', slotCap: 6, temperament: 'loyal',
    moves, stats, aiHabits, mechanics,
  };
}

const sunder = [{ type: 'sunder_on_hit' as const, stacks: 1 }];
const undying = [{ type: 'revive_once' as const, percent: 50 }];

export const ENEMIES: SpeciesDef[] = [
  // Practice (M2)
  enemy('training_dummy', 'Training Dummy', 'neutral', { hp: 260, atk: 6, mag: 6, def: 8, spd: 6 }, ['dummy_swat'], [always('nearest_enemy', 'dummy_swat')]),
  enemy('highland_brute', 'Highland Brute', 'stone', { hp: 150, atk: 24, mag: 6, def: 10, spd: 8 }, ['brute_smash'], [always('nearest_enemy', 'brute_smash')]),
  enemy('star_acolyte', 'Star Acolyte', 'radiant', { hp: 50, atk: 5, mag: 15, def: 5, spd: 10 }, ['star_bolt'], [always('lowest_hp_enemy', 'star_bolt')]),

  // Brutes · Shattered Highlands: heavy hitters whose hits stack Sunder
  enemy('magma_boar', 'Magma Boar', 'ember', { hp: 75, atk: 12, mag: 5, def: 8, spd: 7 }, ['tusk_charge'], [always('nearest_enemy', 'tusk_charge')], sunder),
  enemy('ironback_ram', 'Ironback Ram', 'stone', { hp: 90, atk: 11, mag: 5, def: 10, spd: 6 }, ['ram_slam'], [always('nearest_enemy', 'ram_slam')], sunder),
  enemy('cliff_raptor', 'Cliff Raptor', 'moss', { hp: 55, atk: 12, mag: 5, def: 6, spd: 11 }, ['rake'], [always('nearest_enemy', 'rake')]),
  enemy('boulder_tortoise', 'Boulder Tortoise', 'stone', { hp: 110, atk: 8, mag: 5, def: 12, spd: 5 }, ['shell_bash'], [
    { condition: 'self_hp_below', param: 30, target: 'self', action: 'guard', enabled: true },
    always('nearest_enemy', 'shell_bash'),
  ]),

  // Swarm · Hive Hollows: many weak enemies, backups keep arriving
  enemy('broodling', 'Broodling', 'moss', { hp: 26, atk: 9, mag: 4, def: 4, spd: 9 }, ['nip'], [always('nearest_enemy', 'nip')]),
  enemy('hive_drone', 'Hive Drone', 'ember', { hp: 45, atk: 4, mag: 10, def: 5, spd: 8 }, ['buzz_bolt'], [always('lowest_hp_enemy', 'buzz_bolt')], [
    { type: 'spawn', every: 4, speciesId: 'broodling', count: 1, row: 0 },
  ]),
  enemy('stinger_wasp', 'Stinger Wasp', 'ember', { hp: 35, atk: 13, mag: 4, def: 4, spd: 13 }, ['sting'], [always('nearest_enemy', 'sting')]),
  enemy('acid_grub', 'Acid Grub', 'moss', { hp: 50, atk: 4, mag: 11, def: 6, spd: 7 }, ['acid_spit'], [always('enemy_frontline', 'acid_spit')]),

  // Arcanists · Starfall Ruins: fragile backline casters with long charges
  enemy('rune_owl', 'Rune Owl', 'tide', { hp: 45, atk: 4, mag: 16, def: 5, spd: 9 }, ['arcane_volley'], [always('lowest_hp_enemy', 'arcane_volley')]),
  enemy('warding_golem', 'Warding Golem', 'stone', { hp: 120, atk: 11, mag: 6, def: 16, spd: 6 }, ['stone_fist'], [
    { condition: 'ally_hp_below', param: 60, target: 'lowest_hp_ally', action: 'shield', enabled: true },
    always('nearest_enemy', 'stone_fist'),
  ]),
  enemy('void_moth', 'Void Moth', 'tide', { hp: 40, atk: 4, mag: 12, def: 5, spd: 13 }, ['hush_dust'], [always('highest_threat_enemy', 'hush_dust')]),

  // Undead · Ossuary Depths: revive once unless finished with Radiant; apply Doom
  enemy('bone_rat', 'Bone Rat', 'bone', { hp: 40, atk: 12, mag: 4, def: 6, spd: 10 }, ['gnaw'], [always('nearest_enemy', 'gnaw')], undying),
  enemy('grave_wisp', 'Grave Wisp', 'bone', { hp: 40, atk: 4, mag: 13, def: 5, spd: 9 }, ['wisp_bolt'], [always('lowest_hp_enemy', 'wisp_bolt')], undying),
  enemy('crypt_hound', 'Crypt Hound', 'bone', { hp: 70, atk: 14, mag: 4, def: 9, spd: 9 }, ['grave_bite'], [always('nearest_enemy', 'grave_bite')], undying),
  enemy('shade_bat', 'Shade Bat', 'bone', { hp: 35, atk: 4, mag: 11, def: 4, spd: 12 }, ['doom_whisper'], [always('lowest_hp_enemy', 'doom_whisper')], undying),
];
