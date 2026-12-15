// Shared content types. Every piece of game content is plain data typed here;
// the simulator reads it but never hard-codes any of it.

export type RoleId = 'tank' | 'damage' | 'support' | 'boss';
export type SubRoleId =
  | 'bulwark' | 'brawler' | 'warden'
  | 'striker' | 'caster' | 'skirmisher'
  | 'mender' | 'hexer' | 'tactician'
  | 'boss';

export type ElementId = 'ember' | 'moss' | 'tide' | 'stone' | 'bone' | 'radiant' | 'neutral';
export type FamilyId =
  | 'wyrmkin' | 'golemforged' | 'bonebound' | 'mycelial' | 'wildfang'
  | 'chitin' | 'elemental' | 'deepborn' | 'fae' | 'oddities' | 'boss';

export type Temperament = 'loyal' | 'stubborn' | 'curious';
export type MindId = 'mimic' | 'reader' | 'echo';
export type Rarity = 'common' | 'rare' | 'epic' | 'boss';

export type StatusId =
  | 'guarding' | 'taunting' | 'shielded' | 'burned' | 'poisoned' | 'rooted'
  | 'stunned' | 'silenced' | 'charging' | 'sunder' | 'doom' | 'exposed'
  | 'rallied' | 'thorned';

export type SignalId = 'rally' | 'charging' | 'open' | 'retreat';

export type ConditionId =
  | 'always' | 'self_hp_below' | 'ally_hp_below' | 'enemy_hp_below' | 'first_turn'
  | 'turn_multiple' | 'ally_fainted' | 'ally_has_status' | 'enemy_has_status'
  | 'self_no_status' | 'enemy_charging' | 'boss_present' | 'sunder_at_least'
  | 'enemies_at_least' | 'enemies_in_row' | 'heard_signal' | 'self_sp_at_least';

export type TargetId =
  | 'self' | 'nearest_enemy' | 'enemy_frontline' | 'enemy_backline' | 'lowest_hp_enemy'
  | 'highest_threat_enemy' | 'charging_enemy' | 'boss' | 'last_attacker'
  | 'lowest_hp_ally' | 'ally_with_status' | 'adjacent_allies' | 'all_allies' | 'signal_sender';

export type SharedActionId =
  | 'guard' | 'swap' | 'wait' | 'taunt' | 'shield' | 'interrupt' | 'cleanse'
  | 'emit_rally' | 'emit_charging' | 'emit_open' | 'emit_retreat';

/** A shared action id or a move id. */
export type ActionId = string;

export type Habit = {
  condition: ConditionId;
  param?: number | string;
  target: TargetId;
  action: ActionId;
  enabled: boolean;
};

export type Shape = 'single' | 'row' | 'column' | 'splash' | 'all';

export type Cell = { row: number; col: number }; // row 0 = Front

export type MoveEffect =
  | { type: 'status'; status: StatusId; turns?: number; chance?: number; value?: number }
  | { type: 'shield'; amount: number }
  | { type: 'heal'; power: number }
  | { type: 'charge_gift'; amount: number }
  | { type: 'interrupt' }
  | { type: 'strip_buff' }
  | { type: 'pull_front' }
  | { type: 'percent_max_hp'; percent: number };

export type MoveDef = {
  id: string;
  name: string;
  /** Damage power; 0 for moves that deal no damage. */
  power: number;
  element: ElementId;
  /** physical uses ATK and Stone resists it; elemental uses MAG and Bone resists it. */
  kind: 'physical' | 'elemental';
  range: 'melee' | 'ranged';
  /** Melee move that may reach any enemy row (like a Skirmisher). */
  reachAny?: boolean;
  shape: Shape;
  side: 'enemy' | 'ally';
  /** Turns spent Charging before the move releases. */
  chargeTurns?: number;
  effects: MoveEffect[];
  /** Unlock stage (1–8) that must be reached before the move can be used. */
  stage: number;
  /** Spellpower cost when used as an ability (auto-attacks are always free). See data/spellpower.ts. */
  sp?: number;
};

export type BaseStats = { hp: number; atk: number; mag: number; def: number; spd: number };

/**
 * A species' own passive (DESIGN.md "Species passives"). Built from a small set
 * of effect types so the simulator stays data-driven.
 */
export type PassiveEffect =
  | { type: 'start_shield'; pctMaxHp: number }
  | { type: 'start_status'; status: StatusId; turns: number }
  | { type: 'ally_faint'; sp: number; charge: number }
  | { type: 'shield_bonus'; pct: number }
  | { type: 'regen'; pctMaxHp: number }
  | { type: 'auto_status'; status: StatusId; chance: number }
  | { type: 'sp_when_hit'; every: number }
  | { type: 'status_immune'; status: StatusId }
  | { type: 'bonus_vs_status'; status: StatusId; pct: number }
  | { type: 'every_nth_auto'; n: number; mult: number }
  | { type: 'boss_bonus'; pct: number }
  | { type: 'kill_sp'; sp: number }
  | { type: 'free_casts'; count: number }
  | { type: 'last_stand'; belowPct: number; pct: number }
  | { type: 'opening_charge'; amount: number }
  | { type: 'ability_charge_refund'; amount: number }
  | { type: 'auto_sp'; every: number; who: 'self' | 'ally' }
  | { type: 'heal_bonus'; pct: number }
  | { type: 'signal_sp'; perFight: number }
  | { type: 'battle_start_sp'; sp: number }
  | { type: 'damage_reduction'; pct: number }
  | { type: 'auto_lifeline'; pct: number }
  | { type: 'guardian_heal'; belowPct: number; power: number }
  | { type: 'row_bonus'; row: number; pct: number };

export type PassiveDef = { name: string; text: string; effect: PassiveEffect };

export type SpeciesDef = {
  id: string;
  name: string;
  family: FamilyId;
  element: ElementId;
  role: RoleId;
  subRole: SubRoleId;
  rarity: Rarity;
  slotCap: number;
  temperament: Temperament;
  instinct?: Habit;
  mind?: MindId;
  /** Every move it knows, abilities and auto-attack. */
  moves: string[];
  /** The free auto-attack (DESIGN.md "Auto-attacks, abilities and spellpower"); defaults to moves[0]. */
  auto?: string;
  /** Its own passive, on top of the sub-role passive. */
  passive?: PassiveDef;
  /** Spell capacity at level 1; defaults to the sub-role's. */
  spellCap?: number;
  stats: BaseStats;
  /** Grid footprint; 1×1 unless set. */
  size?: { rows: number; cols: number };
  isBoss?: boolean;
  /** Mechanics (see sim/bossMechanics.ts). Any creature can carry them, not only bosses. */
  mechanics?: BossMechanic[];
  /** Mechanics added at Heroic and Mythic (bosses only). */
  heroicMechanics?: BossMechanic[];
  /** Default habits for enemies and bosses. */
  aiHabits?: Habit[];
};

export type BossMechanic =
  | { type: 'sunder_on_hit'; stacks: number }
  | { type: 'spawn'; every: number; speciesId: string; count: number; row: number }
  | { type: 'revive_once'; percent: number }
  | { type: 'swap_habits'; turns: number[] }
  | { type: 'doom_lowest_every'; turns: number; doomTurns: number }
  | { type: 'silence_party_on_turn'; turn: number; silenceTurns: number }
  | { type: 'exposed_cycle'; every: number; exposedTurns: number; shield: number };

/** Gear (M9): what a creature's items add, worked out by the game layer (game/loot.ts). */
export type GearStatId = 'hp' | 'atk' | 'mag' | 'def' | 'spd' | 'sc' | 'auto';
export type GearSlot = 'weapon' | 'armor' | 'trinket';
export type RuneId = 'thrift' | 'echo' | 'spread' | 'linger' | 'haste' | 'siphon';
export type LegendaryId =
  | 'fang_of_the_pack' | 'grudgebite' | 'quickblade'
  | 'tidecallers_shell' | 'stoneheart_plate' | 'mossweave_mantle'
  | 'ember_heart' | 'choirstone' | 'overflow_lantern';
export type GearLoadout = {
  /** Flat stat bonuses; `auto` is +% auto-attack damage. */
  stats: Partial<Record<GearStatId, number>>;
  /** Ability move id → the rune socketed into it. */
  runes: Record<string, RuneId>;
  legendaries: LegendaryId[];
};

/** A creature as deployed into a battle. Plain data so it can be saved and snapshotted. */
export type CreatureInstance = {
  uid: string;
  speciesId: string;
  level: number;
  habits: Habit[];
  cell: Cell;
  /** Bond level (0–4). Slots = min(slotCap, 2 + bond). Defaults to max. */
  bond?: number;
  /** Optional display name override. */
  name?: string;
  /** Current HP carried in from an earlier fight; defaults to max. */
  hp?: number;
  /** Max HP as a percentage of normal (difficulty scaling for bosses). */
  hpPct?: number;
  /** ATK and MAG as a percentage of normal (difficulty scaling for bosses). */
  powerPct?: number;
  /** Extra mechanics for this instance (e.g. a Heroic boss's second mechanic). */
  extraMechanics?: BossMechanic[];
  /** Evolved (data/evolutions.ts): stats +20% and one trait changes. */
  evolved?: boolean;
  /** Slots lost to Wild Habit extraction (the cap never drops below 2). */
  slotsLost?: number;
  /** Spellpower carried in from an earlier fight; defaults to full. */
  sp?: number;
  /** Attunement ranks (each +1 spell capacity). */
  attune?: number;
  /** Equipped gear and runes (M9). */
  gear?: GearLoadout;
};

/** Rules that apply to a whole battle (Mythic affixes). */
export type BattleRules = {
  /** Enemies under 30% HP deal +50% damage. */
  frenzied?: boolean;
  /** Enemies start with this much Shield. */
  enemyShield?: number;
  /** The player's side can't be healed above this % of max HP. */
  healCapPct?: number;
  /** When Doom runs out on the player's side it deals this % of max HP instead of fainting (Novice). */
  doomDamagePct?: number;
};
