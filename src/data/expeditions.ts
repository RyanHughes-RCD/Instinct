// Expedition content: enemy types (biomes), difficulties, Duo mode, Mythic affixes
// and run timing. See DESIGN.md "Expeditions and bosses".

import type { BattleRules, Cell } from './types';

export type EnemyTypeId = 'brutes' | 'swarm' | 'arcanists' | 'undead' | 'constructs' | 'tricksters';
export type DifficultyId = 'novice' | 'veteran' | 'heroic' | 'mythic';

export type EncounterEntry = {
  speciesId: string; weight: number; place: 'front' | 'back'; heavy?: boolean;
  /** Difficulties where it never appears (e.g. stalling healers against a Novice pair). */
  notAt?: DifficultyId[];
};

export type EnemyTypeDef = {
  id: EnemyTypeId;
  name: string;
  biome: string;
  does: string;
  rewards: string;
  recommended: string;
  bossId: string;
  /** Where the boss stands (anchor cell of its footprint). */
  bossCell: Cell;
  bossMechanic: string;
  bossAnswer: string;
  heroicMechanic: string;
  /** Wild species and how often they appear. */
  table: EncounterEntry[];
  /** Most `heavy` entries in one fight (boss fights allow none as adds). */
  heavyMax?: number;
  /** Part of the MVP map. Others exist in data only. */
  mvp: boolean;
  /** Multiplies the difficulty's boss HP for this type's boss (balance). */
  bossHpMult?: number;
};

export const ENEMY_TYPES: EnemyTypeDef[] = [
  {
    id: 'brutes', name: 'Brutes', biome: 'Shattered Highlands', mvp: true,
    does: '1–2 heavy hitters per fight; their hits stack Sunder',
    rewards: 'Two tanks, taunt swaps, healers',
    recommended: '2 tanks + healer',
    bossId: 'ironhide_behemoth', bossCell: { row: 0, col: 0 }, heavyMax: 2, bossHpMult: 1.25,
    bossMechanic: 'Each hit adds a Sunder stack (+15% damage taken) to its target',
    bossAnswer: 'Both tanks: Another ally has 3+ Sunder → The boss → Taunt',
    heroicMechanic: 'Also Silences your whole party on its 6th turn',
    table: [
      { speciesId: 'magma_boar', weight: 3, place: 'front', heavy: true },
      { speciesId: 'ironback_ram', weight: 3, place: 'front', heavy: true },
      { speciesId: 'cliff_raptor', weight: 2, place: 'front' },
      { speciesId: 'boulder_tortoise', weight: 2, place: 'front' },
    ],
  },
  {
    id: 'swarm', name: 'Swarm', biome: 'Hive Hollows', mvp: true,
    does: 'Many weak enemies fill the grid; backups arrive every few turns',
    rewards: 'Row, Column and Splash damage; enemies_in_row habits',
    recommended: 'Area damage + healer',
    bossId: 'broodmother', bossCell: { row: 2, col: 0 },
    bossMechanic: 'Spawns a full row of 3 Broodlings every 3 turns',
    bossAnswer: '3+ enemies share a row → Enemy frontline → a Row move',
    heroicMechanic: 'Its hits also stack Sunder',
    table: [
      { speciesId: 'broodling', weight: 4, place: 'front' },
      { speciesId: 'stinger_wasp', weight: 3, place: 'front' },
      { speciesId: 'hive_drone', weight: 2, place: 'back' },
      { speciesId: 'acid_grub', weight: 2, place: 'back' },
    ],
  },
  {
    id: 'arcanists', name: 'Arcanists', biome: 'Starfall Ruins', mvp: true,
    does: 'Fragile backline casters with long Charging spells',
    rewards: 'Skirmishers, Interrupts, enemy_backline targeting',
    recommended: 'Skirmisher or Interrupt + tank',
    bossId: 'starwyrm_oracle', bossCell: { row: 2, col: 1 },
    bossMechanic: 'Charges Cataclysm for 3 turns, then hits every ally for 60% max HP',
    bossAnswer: 'An enemy is Charging → Charging enemy → Interrupt',
    heroicMechanic: 'Also puts Doom on your lowest-HP creature every 5 turns',
    table: [
      { speciesId: 'warding_golem', weight: 2, place: 'front', notAt: ['novice'] },
      { speciesId: 'star_acolyte', weight: 3, place: 'back' },
      { speciesId: 'rune_owl', weight: 3, place: 'back' },
      { speciesId: 'void_moth', weight: 2, place: 'back' },
    ],
  },
  {
    id: 'undead', name: 'Undead', biome: 'Ossuary Depths', mvp: true,
    does: 'Enemies revive once unless finished with Radiant damage; they apply Doom',
    rewards: 'Cleanse, Radiant damage, focus fire',
    recommended: 'Cleanse support + Radiant',
    bossId: 'archskull', bossCell: { row: 1, col: 1 },
    bossMechanic: 'Every 4 turns, puts Doom on your lowest-HP creature',
    bossAnswer: 'An ally has Doom → Ally with status → Cleanse',
    heroicMechanic: 'Also raises 2 Bone Rats every 4 turns',
    table: [
      { speciesId: 'bone_rat', weight: 3, place: 'front' },
      { speciesId: 'crypt_hound', weight: 3, place: 'front' },
      { speciesId: 'grave_wisp', weight: 2, place: 'back' },
      { speciesId: 'shade_bat', weight: 2, place: 'back' },
    ],
  },
  {
    id: 'constructs', name: 'Constructs', biome: 'Clockwork Vaults', mvp: false,
    does: 'Start Shielded and become Exposed (+50% damage taken) in cycles',
    rewards: 'Burst timing with Signals, Shield breaking',
    recommended: 'Tactician + burst damage',
    bossId: 'bastion_engine', bossCell: { row: 0, col: 0 },
    bossMechanic: 'Shield 150 that drops for 2 turns every 5 turns (Exposed)',
    bossAnswer: 'Tactician: enemy Exposed → self → Emit Open; damage: heard Open → boss → biggest move',
    heroicMechanic: '—',
    table: [],
  },
  {
    id: 'tricksters', name: 'Tricksters', biome: 'Moonlit Glade', mvp: false,
    does: 'Swap cells, Silence, steal buffs',
    rewards: 'Redundant habits, Cleanse, Hexers',
    recommended: 'Loyal, low-slot creatures',
    bossId: 'the_tangler', bossCell: { row: 1, col: 1 },
    bossMechanic: "On turns 2 and 5, swaps each creature's top two habits",
    bossAnswer: 'Habit lists that still work when reordered',
    heroicMechanic: '—',
    table: [],
  },
];

export type DifficultyDef = {
  id: DifficultyId;
  name: string;
  partyCap: number;
  gridCols: 3 | 4;
  enemies: [number, number];
  levels: [number, number];
  /** Extra enemies standing with the boss. */
  bossAdds: number;
  /** Bosses gain their second mechanic. */
  heroicMechanics: boolean;
  /** Boss max HP as a % of its base. */
  bossHpPct: number;
  /** Boss ATK and MAG, % of normal. */
  bossPowerPct: number;
  /** Other enemies' ATK and MAG, % of normal (Novice is gentler: no healing yet). */
  enemyPowerPct: number;
  /** Boss level. The boss is much stronger than its level suggests, so it sits mid-band. */
  bossLevel: number;
  firstClear: string;
  /** Battle rules for every fight at this difficulty (merged with the Mythic affix). */
  rules?: BattleRules;
};

export const DIFFICULTIES: DifficultyDef[] = [
  { id: 'novice', name: 'Novice', partyCap: 2, gridCols: 3, enemies: [1, 2], levels: [1, 4], bossAdds: 0, heroicMechanics: false, bossHpPct: 30, bossPowerPct: 50, enemyPowerPct: 50, bossLevel: 4, firstClear: 'Unlock stage 2 (Healing)', rules: { doomDamagePct: 50 } },
  { id: 'veteran', name: 'Veteran', partyCap: 3, gridCols: 3, enemies: [2, 3], levels: [8, 15], bossAdds: 0, heroicMechanics: false, bossHpPct: 65, bossPowerPct: 100, enemyPowerPct: 100, bossLevel: 12, firstClear: 'Party size 3, Unlock stage 3 (Threat)' },
  { id: 'heroic', name: 'Heroic', partyCap: 4, gridCols: 4, enemies: [3, 4], levels: [15, 23], bossAdds: 2, heroicMechanics: true, bossHpPct: 140, bossPowerPct: 105, enemyPowerPct: 110, bossLevel: 19, firstClear: 'Party size 4, Unlock stage 7 (Raid mechanics)' },
  { id: 'mythic', name: 'Mythic', partyCap: 5, gridCols: 4, enemies: [4, 5], levels: [23, 30], bossAdds: 2, heroicMechanics: true, bossHpPct: 240, bossPowerPct: 120, enemyPowerPct: 130, bossLevel: 27, firstClear: 'Party size 5, compound chips' },
];

/** Duo versions cap the party at 2 and scale enemies down. */
export const DUO = { partyCap: 2, enemyDelta: -1, levelMult: 0.85, bossAddsDelta: -1, bossHpMult: 0.35, bossPowerMult: 0.7, powerMult: 0.7 };

export type AffixDef = { id: string; name: string; description: string; rules: BattleRules };

/** Mythic weekly affixes. Echoing (enemies use Signals) is not in the rotation yet. */
export const AFFIXES: AffixDef[] = [
  { id: 'frenzied', name: 'Frenzied', description: 'Enemies under 30% HP deal +50% damage', rules: { frenzied: true } },
  { id: 'warded', name: 'Warded', description: 'Enemies start with Shield 20', rules: { enemyShield: 20 } },
  { id: 'crumbling', name: 'Crumbling', description: "Your party can't be healed above 80%", rules: { healCapPct: 80 } },
];

export const EXPEDITION = {
  /** 8 encounters plus a boss. */
  slots: 9,
  restSlot: 3,
  bossSlot: 8,
  restHealPct: 50,
  encounterMs: 90_000,
  offlineCapMs: 8 * 60 * 60 * 1000,
  weekMs: 7 * 24 * 60 * 60 * 1000,
  bossSeedMult: 5,
  seedsBase: 10,
  seedsPerLevel: 2,
};

/**
 * Auto-repeat is a climb: after the authored first lap, each lap is a freshly
 * shuffled set of the dungeon's rooms, tougher than the last, with rest stops
 * only now and then. The party keeps its HP and SP between laps, so the climb
 * ends at a wipe instead of farming the same fights all night.
 */
export const CLIMB = {
  /** Enemy (and boss) levels added per lap after the first... */
  levelsPerLap: 1,
  /** ...up to this many levels above the top of the difficulty's band, so a Novice climb can't level a party to 20. */
  levelHeadroom: 2,
  /**
   * Enemy (and boss) HP and power grow this many percent per lap, compounding,
   * with no cap. Levels stop at the headroom but this doesn't, so every climb
   * meets a wall however far the party has levelled.
   */
  toughPctPerLap: 8,
  /** One extra enemy per fight every this many laps (the grid still caps it). */
  extraEnemyEvery: 3,
  /** At most this many extra enemies per fight. */
  maxExtraEnemies: 2,
  /** Chance that a lap after the first has a rest stop, at a random room. */
  restChance: 0.35,
  /** HP (% of max) every creature gets back after a lap's boss falls; fainted ones stay down until a rest stop. */
  bossHealPct: 50,
};

export function enemyType(id: EnemyTypeId): EnemyTypeDef {
  return ENEMY_TYPES.find((t) => t.id === id)!;
}

export function difficulty(id: DifficultyId): DifficultyDef {
  return DIFFICULTIES.find((d) => d.id === id)!;
}
