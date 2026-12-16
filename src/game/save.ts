// Save format, migrations and export/import (DESIGN.md "Save format").
// Pure conversion between the in-memory GameState and the versioned save
// JSON. Storage and timing live in persistence.ts.

import { INSTANCES } from '../data/dungeons';
import { DIFFICULTIES, ENEMY_TYPES } from '../data/expeditions';
import { TIPS } from '../data/onboarding';
import { BOND_XP, MAX_BOND, TAMER_XP } from '../data/progression';
import { blueprint } from '../data/registry';
import type { Cell } from '../data/types';
import { GEAR_RARITIES, GEAR_SLOTS, LEGENDARIES, RUNES, STAT_SCALE, type GearRarity } from '../data/gear';
import { initialBanners, type BannerState } from './banners';
import { initialLoot, type LootState } from './loot';
import { initialDen, refreshUnlocks, type DenState } from './den';
import type { ExpeditionState } from './expedition';
import type { Onboarding } from './onboarding';
import { fitParty } from './party';
import { rankFor } from './progression';
import type { OwnedCreature } from './roster';
import type { BestiaryEntry, GameState, Preset } from './store';
import type { Egg } from './wild';
import { EGG_TIERS } from '../data/wild';

export const SAVE_KEY = 'instinct-save';
export const CURRENT_VERSION = 3;

type DifficultyName = 'novice' | 'veteran' | 'heroic' | 'mythic';

/**
 * Version 2 (M5). Close to the in-memory GameState. Unlocks are not stored:
 * they are derived from rank, boss clears, extraction and the shop on load,
 * so a save can't claim unlocks it didn't earn. See DECISIONS.md.
 */
export type SaveV2 = {
  version: 2;
  createdAt: number;
  lastSeenAt: number;
  tamer: { rank: number; xp: number; seeds: number };
  extraUnlocks: string[];
  shop: string[];
  creatures: OwnedCreature[];
  party: { uid: string; cell: Cell }[];
  presets: Preset[];
  bossClears: Record<string, DifficultyName[]>;
  /** The run, plus its progress cache (rebuildable by replaying from the seed). */
  expedition?: ExpeditionState;
  eggs: Egg[];
  den: DenState;
  bestiary: Record<string, BestiaryEntry>;
  onboarding: Onboarding;
  nextId: number;
};

/** Version 3 (M9/M10): adds the gear inventory and the banner state; creatures may carry gear and runes. */
export type SaveV3 = Omit<SaveV2, 'version'> & { version: 3; loot: LootState; banners: BannerState };

/** Migrations: MIGRATIONS[n] turns a version-n save into a version-(n+1) save. */
export type Migration = (save: Record<string, unknown>) => Record<string, unknown>;

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * v1 (the M2–M4 sandbox) → v2. Creatures, party, Seeds, boss clears and the
 * run carry over. Rank is rebuilt from the boss clears; the stored unlock
 * lists are dropped (unlocks are derived now). Onboarding counts as done.
 */
export const migrateV1toV2: Migration = (v1) => {
  const o = v1 as Loose;
  const clears: Record<string, DifficultyName[]> = isObj(o.bossClears) ? (o.bossClears as Record<string, DifficultyName[]>) : {};
  let xp = 0;
  for (const list of Object.values(clears)) for (const d of list) xp += (TAMER_XP.firstClear[d] ?? 0) + (TAMER_XP.bossKill[d] ?? 0);
  const tamer = { seeds: isNum(o.tamer?.seeds) ? o.tamer.seeds : 0, xp, rank: rankFor(xp) };
  const creatures = (Array.isArray(o.creatures) ? o.creatures : []).map((c: Loose) => {
    const bond = isNum(c.bond) ? Math.max(0, Math.min(MAX_BOND, c.bond)) : 0;
    const out: Loose = {
      uid: c.uid, speciesId: c.speciesId, level: c.level, xp: isNum(c.xp) ? c.xp : 0,
      bond, bondXp: isNum(c.bondXp) && c.bondXp > 0 ? c.bondXp : BOND_XP[bond], habits: c.habits,
    };
    if (isNum(c.slotsLost) && c.slotsLost > 0) out.slotsLost = c.slotsLost;
    if (c.wildHabit) out.wildHabit = c.wildHabit;
    return out;
  });
  let expedition = o.expedition;
  if (isObj(expedition) && Array.isArray(expedition.results)) {
    expedition = { ...expedition, results: (expedition.results as Loose[]).map((r) => ({ xp: 0, party: [], ...r })) };
  }
  // A v1 save without these is damaged; leave them out so validation says so.
  if (!isNum(o.createdAt) || !Array.isArray(o.creatures)) return { ...o, version: 2 };
  const createdAt: number = o.createdAt;
  const lastSeenAt = isNum(o.lastSeenAt) ? o.lastSeenAt : createdAt;
  return {
    version: 2,
    createdAt,
    lastSeenAt,
    tamer,
    extraUnlocks: [],
    shop: [],
    creatures,
    party: Array.isArray(o.party) ? o.party : [],
    presets: Array.isArray(o.presets) ? o.presets : [],
    bossClears: clears,
    ...(isObj(expedition) ? { expedition } : {}),
    eggs: [],
    den: initialDen(lastSeenAt),
    bestiary: Object.fromEntries(creatures.map((c: Loose) => [c.speciesId, { seen: true, caught: true }])),
    onboarding: { starter: 'sandbox', tutorialDone: true, tips: Object.keys(TIPS) },
    nextId: 1,
  };
};

/** v2 → v3: an empty inventory and fresh banners; nothing else changes. */
export const migrateV2toV3: Migration = (v2) => ({ ...v2, version: 3, loot: initialLoot(), banners: initialBanners() });

export const MIGRATIONS: Record<number, Migration> = { 1: migrateV1toV2, 2: migrateV2toV3 };

// ---------- GameState ↔ save ----------

export function toSave(s: GameState): SaveV3 {
  return structuredClone({
    version: 3 as const,
    createdAt: s.createdAt,
    lastSeenAt: s.lastSeenAt,
    tamer: s.tamer,
    extraUnlocks: s.extraUnlocks,
    shop: s.shop,
    creatures: s.roster,
    party: s.party,
    presets: s.presets,
    bossClears: s.bossClears,
    ...(s.expedition ? { expedition: s.expedition } : {}),
    eggs: s.eggs,
    den: s.den,
    bestiary: s.bestiary,
    onboarding: s.onboarding,
    loot: s.loot,
    banners: s.banners,
    nextId: s.nextId,
  });
}

export function fromSave(save: SaveV3, fightId = 'brute_pair'): GameState {
  const c = structuredClone(save);
  const st = refreshUnlocks({
    createdAt: c.createdAt,
    lastSeenAt: c.lastSeenAt,
    tamer: { ...c.tamer, rank: rankFor(c.tamer.xp) },
    unlocks: { stage: 1, partySize: 2, gridCols: 3 },
    extraUnlocks: c.extraUnlocks,
    shop: c.shop,
    roster: c.creatures,
    party: c.party,
    bossClears: c.bossClears,
    expedition: c.expedition ?? null,
    eggs: c.eggs,
    den: c.den,
    bestiary: c.bestiary,
    presets: c.presets,
    onboarding: c.onboarding,
    loot: c.loot,
    banners: c.banners,
    nextId: c.nextId,
    fightId,
  });
  return { ...st, party: fitParty(st.party, st.unlocks) };
}

// ---------- parsing, migration, validation ----------

const isEggTier = (x: unknown): boolean => typeof x === 'string' && (EGG_TIERS as string[]).includes(x);

export type ParseResult = { ok: true; save: SaveV3 } | { ok: false; error: string };

export function migrate(raw: Record<string, unknown>, migrations: Record<number, Migration> = MIGRATIONS): Record<string, unknown> | string {
  let save = raw;
  const v0 = save.version;
  if (typeof v0 !== 'number' || !Number.isInteger(v0) || v0 < 0) return 'Save has no valid version';
  let v: number = v0;
  if (v > CURRENT_VERSION) return `Save is from a newer version of the game (v${v}); this build reads up to v${CURRENT_VERSION}`;
  while (v < CURRENT_VERSION) {
    const step = migrations[v];
    if (!step) return `No migration from save version ${v}`;
    save = step(save);
    if (save.version !== v + 1) return `Migration from version ${v} did not produce version ${v + 1}`;
    v = save.version as number;
  }
  return save;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isCell = (x: unknown): x is Cell =>
  isObj(x) && Number.isInteger(x.row) && Number.isInteger(x.col) &&
  (x.row as number) >= 0 && (x.row as number) <= 2 && (x.col as number) >= 0 && (x.col as number) <= 3;
const isHabit = (x: unknown): boolean =>
  isObj(x) && typeof x.condition === 'string' && typeof x.target === 'string' && typeof x.action === 'string' &&
  typeof x.enabled === 'boolean';
const knownSpecies = (id: unknown): boolean => {
  if (typeof id !== 'string') return false;
  try {
    blueprint(id);
    return true;
  } catch {
    return false;
  }
};

const isItem = (x: unknown): boolean =>
  isObj(x) && typeof x.id === 'string' && GEAR_SLOTS.some((g) => g.id === x.slot) && GEAR_RARITIES.includes(x.rarity as GearRarity) &&
  isNum(x.level) && typeof x.name === 'string' && Array.isArray(x.lines) &&
  x.lines.every((ln: unknown) => isObj(ln) && typeof ln.stat === 'string' && ln.stat in STAT_SCALE && isNum(ln.roll)) &&
  (x.legendary === undefined || LEGENDARIES.some((d) => d.id === x.legendary));
const isRune = (x: unknown): boolean => isObj(x) && typeof x.id === 'string' && RUNES.some((r) => r.id === x.rune);

function validateExpedition(e: unknown): string | null {
  if (!isObj(e)) return 'expedition is not an object';
  if (!ENEMY_TYPES.some((t) => t.id === e.type)) return `unknown expedition type ${String(e.type)}`;
  if (!DIFFICULTIES.some((d) => d.id === e.difficulty)) return `unknown difficulty ${String(e.difficulty)}`;
  if (e.instance !== undefined && !INSTANCES.some((i) => i.id === e.instance)) return `unknown dungeon ${String(e.instance)}`;
  for (const k of ['seed', 'startedAt', 'encountersCleared', 'resolved', 'seedsEarned', 'runsCompleted'] as const) {
    if (!isNum(e[k])) return `expedition.${k} is not a number`;
  }
  if (typeof e.duo !== 'boolean' || typeof e.autoRepeat !== 'boolean' || typeof e.completed !== 'boolean') return 'expedition flags are invalid';
  if (!Array.isArray(e.partySnapshot) || !e.partySnapshot.every((p: unknown) =>
    isObj(p) && typeof p.uid === 'string' && knownSpecies(p.speciesId) && isNum(p.level) && isCell(p.cell) &&
    Array.isArray(p.habits) && p.habits.every(isHabit))) return 'expedition.partySnapshot is invalid';
  if (!isObj(e.hp) || !Object.values(e.hp).every(isNum)) return 'expedition.hp is invalid';
  if (!Array.isArray(e.results)) return 'expedition.results is invalid';
  if (e.wipedOn !== undefined && !isNum(e.wipedOn)) return 'expedition.wipedOn is invalid';
  if (e.wipeHp !== undefined && (!isObj(e.wipeHp) || !Object.values(e.wipeHp).every(isNum))) return 'expedition.wipeHp is invalid';
  for (const k of ['sp', 'wipeSp'] as const) {
    if (e[k] !== undefined && (!isObj(e[k]) || !Object.values(e[k] as object).every(isNum))) return `expedition.${k} is invalid`;
  }
  return null;
}


function validate(s: Record<string, unknown>): string | null {
  if (!isNum(s.createdAt)) return 'createdAt is missing';
  if (!isObj(s.tamer) || !isNum(s.tamer.rank) || !isNum(s.tamer.xp) || !isNum(s.tamer.seeds)) return 'tamer is invalid';
  if (!Array.isArray(s.extraUnlocks) || !s.extraUnlocks.every((x) => typeof x === 'string')) return 'extraUnlocks is invalid';
  if (!Array.isArray(s.shop) || !s.shop.every((x) => typeof x === 'string')) return 'shop is invalid';
  if (!Array.isArray(s.creatures)) return 'creatures is not a list';
  for (const c of s.creatures) {
    if (!isObj(c) || typeof c.uid !== 'string') return 'a creature has no uid';
    if (!knownSpecies(c.speciesId)) return `unknown species ${String(c.speciesId)}`;
    if (!isNum(c.level) || !isNum(c.bond) || !isNum(c.xp) || !isNum(c.bondXp)) return `creature ${c.uid} has an invalid level, XP or bond`;
    if (!Array.isArray(c.habits) || !c.habits.every(isHabit)) return `creature ${c.uid} has invalid habits`;
    if (c.wildHabit !== undefined && !isHabit(c.wildHabit)) return `creature ${c.uid} has an invalid Wild Habit`;
    if (c.attune !== undefined && (!isNum(c.attune) || c.attune < 0)) return `creature ${c.uid} has an invalid Attunement`;
    if (c.gear !== undefined && (!isObj(c.gear) || !Object.entries(c.gear).every(([k, i]) => GEAR_SLOTS.some((g) => g.id === k) && isItem(i)))) {
      return `creature ${c.uid} has invalid gear`;
    }
    if (c.runes !== undefined && (!Array.isArray(c.runes) || !c.runes.every((x) => isObj(x) && typeof x.move === 'string' && isRune(x.rune)))) {
      return `creature ${c.uid} has invalid runes`;
    }
  }
  const uids = new Set((s.creatures as { uid: string }[]).map((c) => c.uid));
  if (uids.size !== s.creatures.length) return 'two creatures share a uid';
  if (!Array.isArray(s.party) || !s.party.every((p) => isObj(p) && typeof p.uid === 'string' && uids.has(p.uid) && isCell(p.cell))) {
    return 'party is invalid';
  }
  if (!Array.isArray(s.presets) || !s.presets.every((p) => isObj(p) && typeof p.name === 'string' && Array.isArray(p.party) &&
    p.party.every((x: unknown) => isObj(x) && typeof x.uid === 'string' && isCell(x.cell) && Array.isArray(x.habits) && x.habits.every(isHabit)))) {
    return 'presets are invalid';
  }
  if (!isObj(s.bossClears)) return 'bossClears is invalid';
  if (s.expedition !== undefined) {
    const err = validateExpedition(s.expedition);
    if (err) return err;
  }
  if (!Array.isArray(s.eggs) || !s.eggs.every((e) => isObj(e) && typeof e.id === 'string' && knownSpecies(e.speciesId) && isNum(e.level) &&
    (e.hatchAt === undefined || isNum(e.hatchAt)) && (e.wildHabit === undefined || isHabit(e.wildHabit)) &&
    (e.eggRarity === undefined || isEggTier(e.eggRarity)) && (e.hatchRarity === undefined || isEggTier(e.hatchRarity)))) return 'eggs are invalid';
  const d = s.den;
  if (!isObj(d) || !isNum(d.capacity) || !isNum(d.hearthSince) || !isObj(d.slots) || !Object.values(d.slots).every(isNum) ||
    !Array.isArray(d.trips) || !d.trips.every((t) => isObj(t) && typeof t.id === 'string' && Array.isArray(t.uids) && isNum(t.hours) &&
      isNum(t.startedAt) && isNum(t.seed))) return 'den is invalid';
  if (!isObj(s.bestiary)) return 'bestiary is invalid';
  const o = s.onboarding;
  if (!isObj(o) || typeof o.tutorialDone !== 'boolean' || !Array.isArray(o.tips) || (o.starter !== null && typeof o.starter !== 'string')) {
    return 'onboarding is invalid';
  }
  const l = s.loot;
  if (!isObj(l) || !Array.isArray(l.items) || !l.items.every(isItem) || !Array.isArray(l.runes) || !l.runes.every(isRune) || !isNum(l.dust)) {
    return 'loot is invalid';
  }
  const b = s.banners;
  if (!isObj(b) || !isNum(b.moonstones) || !isNum(b.earned) || !isNum(b.essence) || !isObj(b.creature) || !isNum(b.creature.pulls) ||
    !isNum(b.creature.sinceEpic) || typeof b.creature.guaranteeFeatured !== 'boolean' || !isObj(b.gear) || !isNum(b.gear.pulls) ||
    !isNum(b.gear.sinceLegendary) || !isObj(b.daily) || !isNum(b.daily.day) || !Array.isArray(b.daily.paid)) return 'banners are invalid';
  if (!isNum(s.nextId)) return 'nextId is invalid';
  return null;
}


/** Parse a save from its JSON text, migrating and validating it. */
export function parseSave(json: string, migrations: Record<number, Migration> = MIGRATIONS): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'Save is not valid JSON' };
  }
  if (!isObj(raw)) return { ok: false, error: 'Save is not an object' };
  const migrated = migrate(raw, migrations);
  if (typeof migrated === 'string') return { ok: false, error: migrated };
  const err = validate(migrated);
  if (err) return { ok: false, error: `Save is damaged: ${err}` };
  return { ok: true, save: migrated as unknown as SaveV3 };
}

export function serialize(save: SaveV3): string {
  return JSON.stringify(save);
}

// ---------- export / import (base64 JSON) ----------

export function exportSave(save: SaveV3): string {
  const bytes = new TextEncoder().encode(serialize(save));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function importSave(text: string): ParseResult {
  const clean = text.replace(/\s+/g, '');
  if (!clean) return { ok: false, error: 'Paste a save string first' };
  let json: string;
  try {
    const bin = atob(clean);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, error: 'That is not a save string (it is not valid base64)' };
  }
  return parseSave(json);
}
