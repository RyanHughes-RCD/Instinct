// Gear and runes (DESIGN.md "Gear and runes (M9)"). All numbers live here;
// rolling and equipping are in game/loot.ts, the combat effects in src/sim/.

import type { GearSlot, GearStatId, LegendaryId, RuneId } from './types';

export type GearRarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export const GEAR_RARITIES: GearRarity[] = ['common', 'uncommon', 'rare', 'legendary'];

export const GEAR_SLOTS: { id: GearSlot; name: string; main: GearStatId[]; secondary: GearStatId[]; icon: string }[] = [
  { id: 'weapon', name: 'Weapon', main: ['atk', 'mag'], secondary: ['hp', 'def', 'spd', 'auto'], icon: '🗡' },
  { id: 'armor', name: 'Armor', main: ['hp', 'def'], secondary: ['atk', 'mag', 'spd', 'sc'], icon: '🛡' },
  { id: 'trinket', name: 'Trinket', main: ['spd', 'sc'], secondary: ['hp', 'atk', 'mag', 'def'], icon: '✧' },
];

export function slotDef(id: GearSlot) {
  return GEAR_SLOTS.find((s) => s.id === id)!;
}

/** Stat value of a line = (base + perLevel × item level) × roll% (× secondaryMult), at least 1. */
export const STAT_SCALE: Record<GearStatId, { name: string; short: string; base: number; perLevel: number }> = {
  hp: { name: 'HP', short: 'HP', base: 5, perLevel: 1.5 },
  atk: { name: 'Attack', short: 'ATK', base: 1, perLevel: 0.25 },
  mag: { name: 'Magic', short: 'MAG', base: 1, perLevel: 0.25 },
  def: { name: 'Defense', short: 'DEF', base: 1, perLevel: 0.2 },
  spd: { name: 'Speed', short: 'SPD', base: 1, perLevel: 1 / 12 },
  sc: { name: 'Spell capacity', short: 'SC', base: 1, perLevel: 1 / 25 },
  auto: { name: 'Auto-attack damage', short: '% auto', base: 5, perLevel: 0.4 },
};

export const GEAR = {
  /** Lines per rarity: Common 1, Uncommon 2, Rare and Legendary 3. */
  lines: { common: 1, uncommon: 2, rare: 3, legendary: 3 } as Record<GearRarity, number>,
  /** Rare and Legendary items add a rune socket. */
  socket: { common: false, uncommon: false, rare: true, legendary: true } as Record<GearRarity, boolean>,
  /** Secondary lines are worth this share of a main line. */
  secondaryMult: 0.6,
  /** Each line rolls this percent of its full value. */
  rollRange: [80, 120] as [number, number],
  maxLevel: 30,
  /** Percent chance of an item after a won fight (bosses always drop one). */
  fightChancePct: 15,
  /** Percent chance of a rune from a boss chest, and from a finished scouting trip. */
  bossRuneChancePct: 50,
  scoutRuneChancePct: 30,
  /** Unassigned items beyond this are salvaged straight into Dust. */
  inventoryCap: 60,
  runeCap: 30,
};

/** Rarity weights by source. */
export const DROP_WEIGHTS: Record<'fight' | 'boss' | 'bossHigh', Record<GearRarity, number>> = {
  fight: { common: 55, uncommon: 32, rare: 11, legendary: 2 },
  boss: { common: 0, uncommon: 45, rare: 45, legendary: 10 },
  /** Heroic and Mythic bosses: Rare or better. */
  bossHigh: { common: 0, uncommon: 0, rare: 70, legendary: 30 },
};

/** Dust from salvage, and what it buys. */
export const DUST = {
  salvage: { common: 5, uncommon: 10, rare: 25, legendary: 60 } as Record<GearRarity, number>,
  rune: 15,
  /** Reroll one line: new stat (a secondary) or new roll (the main stat). */
  reroll: 30,
  /** Upgrade: +upgradeLevels item level for upgradeBase + upgradePerLevel × level. */
  upgradeLevels: 3,
  upgradeBase: 20,
  upgradePerLevel: 2,
};

export type RuneDef = { id: RuneId; name: string; text: string };
export const RUNES: RuneDef[] = [
  { id: 'thrift', name: 'Thrift', text: '−1 SP cost (minimum 1)' },
  { id: 'echo', name: 'Echo', text: '25% chance to fire again at half power for free' },
  { id: 'spread', name: 'Spread', text: 'Single-target becomes Splash at 60%' },
  { id: 'linger', name: 'Linger', text: 'Statuses it applies last +1 turn' },
  { id: 'haste', name: 'Haste', text: 'Refunds 30 charge' },
  { id: 'siphon', name: 'Siphon', text: 'Heals the caster for 15% of the damage dealt' },
];
export function runeDef(id: RuneId): RuneDef {
  return RUNES.find((r) => r.id === id)!;
}

export const RUNE_NUMBERS = {
  echoChance: 0.25,
  echoPower: 0.5,
  hasteCharge: 30,
  siphonPct: 15,
};

export type LegendaryDef = { id: LegendaryId; name: string; slot: GearSlot; text: string; bestOn: string };
/** Legendaries change how a creature plays; each suits a sub-role or a mechanic. */
export const LEGENDARIES: LegendaryDef[] = [
  { id: 'fang_of_the_pack', name: 'Fang of the Pack', slot: 'weapon', text: 'Auto-attacks also hit a Splash at 40%', bestOn: 'Strikers and Skirmishers into Swarm' },
  { id: 'grudgebite', name: 'Grudgebite', slot: 'weapon', text: '+30% damage to whoever hit it last', bestOn: 'Brawlers and Front-row tanks' },
  { id: 'quickblade', name: 'Quickblade', slot: 'weapon', text: 'A killing blow refunds 50 charge', bestOn: 'Skirmishers that finish off the Back row' },
  { id: 'tidecallers_shell', name: 'Tidecaller’s Shell', slot: 'armor', text: 'Taunt also restores 1 SP', bestOn: 'Tanks that taunt often' },
  { id: 'stoneheart_plate', name: 'Stoneheart Plate', slot: 'armor', text: 'Guard also gives Shield for 10% of max HP', bestOn: 'Bulwarks with a Guard habit' },
  { id: 'mossweave_mantle', name: 'Mossweave Mantle', slot: 'armor', text: 'Heals on this creature are 20% stronger', bestOn: 'Whoever the Menders keep alive' },
  { id: 'ember_heart', name: 'Ember Heart', slot: 'trinket', text: 'Charged abilities cost 1 less SP (minimum 1)', bestOn: 'Emberwyrm, Frostdrake, Thunderwyvern' },
  { id: 'choirstone', name: 'Choirstone', slot: 'trinket', text: 'Signals also give each listener +10 charge', bestOn: 'Tacticians' },
  { id: 'overflow_lantern', name: 'Overflow Lantern', slot: 'trinket', text: 'Overhealing from its heals becomes Shield', bestOn: 'Menders' },
];
export function legendaryDef(id: LegendaryId): LegendaryDef {
  return LEGENDARIES.find((l) => l.id === id)!;
}

export const LEGENDARY_NUMBERS = {
  fangSplashPct: 40,
  grudgePct: 30,
  quickbladeCharge: 50,
  tidecallerSp: 1,
  stoneheartShieldPct: 10,
  mossweaveHealPct: 20,
  choirCharge: 10,
};

/** Name parts for generated items (cosmetic). */
export const ITEM_NAMES: Record<GearSlot, Record<'common' | 'uncommon' | 'rare', string[]>> = {
  weapon: { common: ['Bone Shiv', 'Flint Claw', 'Twig Wand'], uncommon: ['Ironfang', 'Ember Rod', 'Tide Hook'], rare: ['Starsteel Talon', 'Runed Scepter', 'Abyss Edge'] },
  armor: { common: ['Bark Vest', 'Hide Wrap', 'Moss Pad'], uncommon: ['Scale Coat', 'Shellguard', 'Rootmail'], rare: ['Geode Carapace', 'Wyrmhide', 'Coral Bulwark'] },
  trinket: { common: ['Pebble Charm', 'Feather Tag', 'Glow Bead'], uncommon: ['Moon Locket', 'Spore Pendant', 'Bell Charm'], rare: ['Prism Eye', 'Lantern Core', 'Rune Heart'] },
};
