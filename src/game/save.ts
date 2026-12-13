// Save format, migrations and export/import (DESIGN.md "Save format").
// Pure conversion between the in-memory GameState and the versioned SaveV1
// JSON. Storage and timing live in persistence.ts.

import { CONDITIONS } from '../data/conditions';
import { DIFFICULTIES, ENEMY_TYPES } from '../data/expeditions';
import { blueprint } from '../data/registry';
import { TARGETS } from '../data/targets';
import type { Cell, Habit } from '../data/types';
import { UNLOCK_STAGES } from '../data/unlocks';
import type { ExpeditionState } from './expedition';
import type { GameState } from './store';
import { MAX_STAGE, type UnlockState } from './unlocks';

export const SAVE_KEY = 'instinct-save';
export const CURRENT_VERSION = 1;

type DifficultyName = 'novice' | 'veteran' | 'heroic' | 'mythic';

export type SaveV1 = {
  version: 1;
  createdAt: number;
  /** Not in the DESIGN.md schema: when the game was last open, for the return summary. */
  lastSeenAt: number;
  tamer: { rank: number; xp: number; seeds: number };
  unlocked: {
    conditions: string[]; targets: string[]; actions: string[]; effects: string[];
    compounds: string[]; params: string[];
  };
  limits: { partySize: number; gridCols: 3 | 4 };
  creatures: {
    uid: string; speciesId: string; level: number; xp: number; bond: number; bondXp: number;
    slotsLost: number; habits: Habit[]; wildHabit?: Habit; station?: string;
  }[];
  party: { uid: string; cell: Cell }[];
  presets: { name: string; party: { uid: string; cell: Cell; habits: Habit[] }[] }[];
  bossClears: Record<string, DifficultyName[]>;
  /**
   * The DESIGN.md fields (type … wipedOn) plus the progress cache
   * (resolved, hp, seedsEarned, results …). The cache can be rebuilt by
   * replaying from the seed, but keeping it makes loading instant.
   */
  expedition?: ExpeditionState;
  den: { capacity: number; stations: Record<string, { slots: number; uids: string[]; startedAt?: number }> };
  eggs: { speciesId: string; hatchAt?: number; wildHabit?: Habit }[];
  endlessRecord: number;
  habitTemplates: { name: string; subRole: string; habits: Habit[] }[];
  bestiary: Record<string, { seen: boolean; caught: boolean; masteryStars: 0 | 1 | 2 | 3; wins: number }>;
  bounties: { weekId: string; ids: string[]; completed: string[] };
};

/** Migrations: MIGRATIONS[n] turns a version-n save into a version-(n+1) save. */
export type Migration = (save: Record<string, unknown>) => Record<string, unknown>;
export const MIGRATIONS: Record<number, Migration> = {};

// ---------- unlock lists ↔ stage ----------

function unlockedFor(stage: number): SaveV1['unlocked'] {
  const stages = UNLOCK_STAGES.filter((s) => s.stage <= stage);
  return {
    conditions: CONDITIONS.filter((c) => c.stage <= stage).map((c) => c.id),
    targets: TARGETS.filter((t) => t.stage <= stage).map((t) => t.id),
    actions: stages.flatMap((s) => s.actions),
    effects: stages.flatMap((s) => s.effects),
    compounds: [],
    params: [],
  };
}

/** The highest stage whose shared actions (and every earlier stage's) are all unlocked. */
function stageFrom(unlocked: SaveV1['unlocked']): number {
  const have = new Set(unlocked.actions);
  let stage = 0;
  for (const s of UNLOCK_STAGES) {
    if (!s.actions.every((a) => have.has(a))) break;
    stage = s.stage;
  }
  return Math.max(1, Math.min(MAX_STAGE, stage));
}

// ---------- GameState ↔ SaveV1 ----------

export function toSave(s: GameState): SaveV1 {
  return {
    version: 1,
    createdAt: s.createdAt,
    lastSeenAt: s.lastSeenAt,
    tamer: { ...s.tamer },
    unlocked: unlockedFor(s.unlocks.stage),
    limits: { partySize: s.unlocks.partySize, gridCols: s.unlocks.gridCols },
    creatures: s.roster.map((c) => ({
      uid: c.uid, speciesId: c.speciesId, level: c.level, xp: 0, bond: c.bond, bondXp: 0, slotsLost: 0,
      habits: c.habits.map((h) => ({ ...h })),
    })),
    party: s.party.map((p) => ({ uid: p.uid, cell: { ...p.cell } })),
    presets: [],
    bossClears: Object.fromEntries(Object.entries(s.bossClears).map(([k, v]) => [k, [...v]])),
    ...(s.expedition ? { expedition: structuredClone(s.expedition) } : {}),
    den: { capacity: 0, stations: {} },
    eggs: [],
    endlessRecord: 0,
    habitTemplates: [],
    bestiary: {},
    bounties: { weekId: '', ids: [], completed: [] },
  };
}

export function fromSave(save: SaveV1, fightId = 'brute_pair'): GameState {
  const unlocks: UnlockState = {
    stage: stageFrom(save.unlocked),
    partySize: save.limits.partySize,
    gridCols: save.limits.gridCols,
  };
  return {
    createdAt: save.createdAt,
    lastSeenAt: save.lastSeenAt,
    tamer: { ...save.tamer },
    unlocks,
    roster: save.creatures.map((c) => ({
      uid: c.uid, speciesId: c.speciesId, level: c.level, bond: c.bond, habits: c.habits.map((h) => ({ ...h })),
    })),
    party: save.party.map((p) => ({ uid: p.uid, cell: { ...p.cell } })),
    bossClears: Object.fromEntries(Object.entries(save.bossClears).map(([k, v]) => [k, [...v]])),
    expedition: save.expedition ? structuredClone(save.expedition) : null,
    fightId,
  };
}

// ---------- parsing, migration, validation ----------

export type ParseResult = { ok: true; save: SaveV1 } | { ok: false; error: string };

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

function validateExpedition(e: unknown): string | null {
  if (!isObj(e)) return 'expedition is not an object';
  if (!ENEMY_TYPES.some((t) => t.id === e.type)) return `unknown expedition type ${String(e.type)}`;
  if (!DIFFICULTIES.some((d) => d.id === e.difficulty)) return `unknown difficulty ${String(e.difficulty)}`;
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
  return null;
}

function validate(s: Record<string, unknown>): string | null {
  if (!isNum(s.createdAt)) return 'createdAt is missing';
  if (!isObj(s.tamer) || !isNum(s.tamer.rank) || !isNum(s.tamer.xp) || !isNum(s.tamer.seeds)) return 'tamer is invalid';
  if (!isObj(s.unlocked) || !Array.isArray(s.unlocked.actions)) return 'unlocked is invalid';
  if (!isObj(s.limits) || !isNum(s.limits.partySize) || (s.limits.gridCols !== 3 && s.limits.gridCols !== 4)) return 'limits are invalid';
  if (!Array.isArray(s.creatures)) return 'creatures is not a list';
  for (const c of s.creatures) {
    if (!isObj(c) || typeof c.uid !== 'string') return 'a creature has no uid';
    if (!knownSpecies(c.speciesId)) return `unknown species ${String(c.speciesId)}`;
    if (!isNum(c.level) || !isNum(c.bond)) return `creature ${c.uid} has an invalid level or bond`;
    if (!Array.isArray(c.habits) || !c.habits.every(isHabit)) return `creature ${c.uid} has invalid habits`;
  }
  const uids = new Set((s.creatures as { uid: string }[]).map((c) => c.uid));
  if (!Array.isArray(s.party) || !s.party.every((p) => isObj(p) && typeof p.uid === 'string' && uids.has(p.uid) && isCell(p.cell))) {
    return 'party is invalid';
  }
  if (!isObj(s.bossClears)) return 'bossClears is invalid';
  if (s.expedition !== undefined) {
    const err = validateExpedition(s.expedition);
    if (err) return err;
  }
  return null;
}

/** Fill in fields that older or hand-edited saves may leave out. */
function withDefaults(s: Record<string, unknown>): SaveV1 {
  const base = s as unknown as SaveV1;
  return {
    ...base,
    lastSeenAt: isNum(s.lastSeenAt) ? s.lastSeenAt : base.createdAt,
    presets: Array.isArray(s.presets) ? base.presets : [],
    den: isObj(s.den) ? base.den : { capacity: 0, stations: {} },
    eggs: Array.isArray(s.eggs) ? base.eggs : [],
    endlessRecord: isNum(s.endlessRecord) ? s.endlessRecord : 0,
    habitTemplates: Array.isArray(s.habitTemplates) ? base.habitTemplates : [],
    bestiary: isObj(s.bestiary) ? base.bestiary : {},
    bounties: isObj(s.bounties) ? base.bounties : { weekId: '', ids: [], completed: [] },
  };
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
  return { ok: true, save: withDefaults(migrated) };
}

export function serialize(save: SaveV1): string {
  return JSON.stringify(save);
}

// ---------- export / import (base64 JSON) ----------

export function exportSave(save: SaveV1): string {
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
