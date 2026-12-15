// Gear and runes (DESIGN.md "Gear and runes (M9)"): rolling drops, the
// inventory, equipping, rune sockets, salvage into Dust, rerolls and upgrades,
// and the numbers behind the Loot compare view. Deterministic: every roll
// comes from a seeded RngState.

import {
  DROP_WEIGHTS, DUST, GEAR, GEAR_RARITIES, GEAR_SLOTS, ITEM_NAMES, LEGENDARIES, RUNES, STAT_SCALE, legendaryDef, slotDef,
  type GearRarity,
} from '../data/gear';
import { moveDef } from '../data/moves';
import { blueprint } from '../data/registry';
import { abilityMoves } from '../data/spellpower';
import type { GearLoadout, GearSlot, GearStatId, LegendaryId, RuneId } from '../data/types';
import { nextFloat, nextInt, type RngState } from '../sim/rng';
import { spellCapOf } from '../sim/state';
import type { OwnedCreature } from './roster';
import type { GameState } from './store';

export type GearLine = { stat: GearStatId; /** Percent of the full value, 80–120. */ roll: number };
export type GearItem = {
  id: string;
  slot: GearSlot;
  rarity: GearRarity;
  /** Item level: the enemy level of the fight that dropped it. */
  level: number;
  /** lines[0] is the main stat. */
  lines: GearLine[];
  legendary?: LegendaryId;
  name: string;
  /** Not looked at yet (the Loot tab marks it New). */
  fresh?: boolean;
};
export type GearRoll = Omit<GearItem, 'id'>;
export type RuneItem = { id: string; rune: RuneId; fresh?: boolean };
export type SocketedRune = { move: string; rune: RuneItem };
export type LootState = { items: GearItem[]; runes: RuneItem[]; dust: number };
/** What one encounter (or scouting trip, or banner pull) brings. */
export type LootDrop = { items: GearRoll[]; runes: RuneId[] };

type Result = GameState | string;

export function initialLoot(): LootState {
  return { items: [], runes: [], dust: 0 };
}

// ---------------------------------------------------------------- numbers

export function clampLevel(level: number): number {
  return Math.max(1, Math.min(GEAR.maxLevel, Math.floor(level)));
}

/** A line's value at an item level. */
export function lineValue(line: GearLine, level: number, main: boolean): number {
  const sc = STAT_SCALE[line.stat];
  const full = (sc.base + sc.perLevel * level) * (main ? 1 : GEAR.secondaryMult);
  return Math.max(1, Math.round((full * line.roll) / 100));
}

/** Everything the item adds. */
export function itemStats(item: Pick<GearItem, 'lines' | 'level'>): Partial<Record<GearStatId, number>> {
  const out: Partial<Record<GearStatId, number>> = {};
  item.lines.forEach((l, i) => { out[l.stat] = (out[l.stat] ?? 0) + lineValue(l, item.level, i === 0); });
  return out;
}

export function hasSocket(item: Pick<GearItem, 'rarity'>): boolean {
  return GEAR.socket[item.rarity];
}

export function formatStat(stat: GearStatId, v: number): string {
  const sign = v >= 0 ? '+' : '−';
  return stat === 'auto' ? `${sign}${Math.abs(v)}% auto` : `${sign}${Math.abs(v)} ${STAT_SCALE[stat].short}`;
}

// ---------------------------------------------------------------- rolling

function pickWeighted<T extends string>(r: RngState, w: Record<T, number>): T {
  const entries = (Object.entries(w) as [T, number][]).filter(([, n]) => n > 0);
  let roll = nextFloat(r) * entries.reduce((a, [, n]) => a + n, 0);
  for (const [k, n] of entries) {
    roll -= n;
    if (roll < 0) return k;
  }
  return entries[entries.length - 1][0];
}

function pick<T>(r: RngState, list: T[]): T {
  return list[nextInt(r, list.length)];
}

function rollLine(r: RngState, stat: GearStatId): GearLine {
  const [lo, hi] = GEAR.rollRange;
  return { stat, roll: lo + nextInt(r, hi - lo + 1) };
}

/** One item of a given rarity (and slot, if set). */
export function rollItem(r: RngState, rarity: GearRarity, level: number, slot?: GearSlot, legendary?: LegendaryId): GearRoll {
  const leg = rarity === 'legendary' ? (legendary ? legendaryDef(legendary) : pick(r, slot ? LEGENDARIES.filter((l) => l.slot === slot) : LEGENDARIES)) : undefined;
  const s = slotDef(leg?.slot ?? slot ?? pick(r, GEAR_SLOTS).id);
  const lines = [rollLine(r, pick(r, s.main))];
  const pool = s.secondary.filter((x) => x !== lines[0].stat);
  while (lines.length < GEAR.lines[rarity] && pool.length) {
    const stat = pool.splice(nextInt(r, pool.length), 1)[0];
    lines.push(rollLine(r, stat));
  }
  const name = leg ? leg.name : pick(r, ITEM_NAMES[s.id][rarity === 'common' ? 'common' : rarity === 'uncommon' ? 'uncommon' : 'rare']);
  return { slot: s.id, rarity, level: clampLevel(level), lines, ...(leg ? { legendary: leg.id } : {}), name };
}

export function rollRune(r: RngState): RuneId {
  return pick(r, RUNES).id;
}

/** Encounter loot: 15% for an item after a won fight; bosses always drop one (Rare+ at Heroic and Mythic) and often a rune. */
export function rollEncounterLoot(r: RngState, level: number, boss: boolean, high: boolean): LootDrop | null {
  if (!boss) {
    if (nextFloat(r) * 100 >= GEAR.fightChancePct) return null;
    return { items: [rollItem(r, pickWeighted(r, DROP_WEIGHTS.fight), level)], runes: [] };
  }
  const item = rollItem(r, pickWeighted(r, high ? DROP_WEIGHTS.bossHigh : DROP_WEIGHTS.boss), level);
  const runes = nextFloat(r) * 100 < GEAR.bossRuneChancePct ? [rollRune(r)] : [];
  return { items: [item], runes };
}

// ---------------------------------------------------------------- the inventory

function newId(st: GameState, prefix: string): [string, GameState] {
  return [`${prefix}${st.nextId}`, { ...st, nextId: st.nextId + 1 }];
}

/**
 * Put a drop into the inventory. Items past the cap are salvaged at once
 * (the lowest-value ones), so a long idle stretch can't overflow the save.
 */
export function addLoot(st: GameState, drop: LootDrop): { state: GameState; items: GearItem[]; runes: RuneItem[]; dust: number } {
  let next = st;
  const items: GearItem[] = [];
  const runes: RuneItem[] = [];
  for (const roll of drop.items) {
    const [id, s2] = newId(next, 'g');
    next = s2;
    items.push({ ...roll, id, fresh: true });
  }
  for (const rune of drop.runes) {
    const [id, s2] = newId(next, 'r');
    next = s2;
    runes.push({ id, rune, fresh: true });
  }
  let all = [...next.loot.items, ...items];
  let allRunes = [...next.loot.runes, ...runes];
  let dust = 0;
  if (all.length > GEAR.inventoryCap) {
    const rank = (i: GearItem) => GEAR_RARITIES.indexOf(i.rarity) * 100 + i.level;
    const drop_ = [...all].sort((a, b) => rank(a) - rank(b)).slice(0, all.length - GEAR.inventoryCap);
    dust += drop_.reduce((a, i) => a + salvageValue(i), 0);
    all = all.filter((i) => !drop_.includes(i));
  }
  if (allRunes.length > GEAR.runeCap) {
    const extra = allRunes.length - GEAR.runeCap;
    dust += extra * DUST.rune;
    allRunes = allRunes.slice(extra);
  }
  next = { ...next, loot: { items: all, runes: allRunes, dust: next.loot.dust + dust } };
  return { state: next, items: items.filter((i) => all.includes(i)), runes: runes.filter((x) => allRunes.includes(x)), dust };
}

export function markSeen(st: GameState): GameState {
  if (!st.loot.items.some((i) => i.fresh) && !st.loot.runes.some((x) => x.fresh)) return st;
  return {
    ...st,
    loot: {
      ...st.loot,
      items: st.loot.items.map(({ fresh: _f, ...i }) => i),
      runes: st.loot.runes.map(({ fresh: _f, ...x }) => x),
    },
  };
}

export function freshCount(st: GameState): number {
  return st.loot.items.filter((i) => i.fresh).length + st.loot.runes.filter((x) => x.fresh).length;
}

// ---------------------------------------------------------------- equipping

export function equipped(c: OwnedCreature, slot: GearSlot): GearItem | undefined {
  return c.gear?.[slot];
}

/** Rune sockets: one per equipped Rare or Legendary item. */
export function socketsOf(c: OwnedCreature): number {
  return GEAR_SLOTS.filter((s) => { const it = c.gear?.[s.id]; return it && hasSocket(it); }).length;
}

/** The battle loadout: summed stats, active runes (up to the socket count) and legendaries. */
export function loadoutOf(c: OwnedCreature): GearLoadout | undefined {
  const items = GEAR_SLOTS.map((s) => c.gear?.[s.id]).filter((x): x is GearItem => !!x);
  if (!items.length && !c.runes?.length) return undefined;
  const stats: Partial<Record<GearStatId, number>> = {};
  for (const it of items) for (const [k, v] of Object.entries(itemStats(it)) as [GearStatId, number][]) stats[k] = (stats[k] ?? 0) + v;
  const runes: Record<string, RuneId> = {};
  for (const r of (c.runes ?? []).slice(0, socketsOf(c))) runes[r.move] = r.rune.rune;
  const legendaries = items.map((i) => i.legendary).filter((x): x is LegendaryId => !!x);
  return { stats, runes, legendaries };
}

/** Spell capacity of an owned creature, gear included. */
export function ownedSpellCap(c: OwnedCreature): number {
  const { gear: _g, ...rest } = c;
  return spellCapOf({ ...rest, gear: loadoutOf(c) });
}

function withCreature(st: GameState, uid: string, f: (c: OwnedCreature) => OwnedCreature): GameState {
  return { ...st, roster: st.roster.map((c) => (c.uid === uid ? f(c) : c)) };
}

/** Runes beyond the socket count go back to the inventory. */
function trimRunes(c: OwnedCreature): { creature: OwnedCreature; freed: RuneItem[] } {
  const runes = c.runes ?? [];
  const n = socketsOf(c);
  if (runes.length <= n) return { creature: c, freed: [] };
  return { creature: { ...c, runes: runes.slice(0, n) }, freed: runes.slice(n).map((r) => r.rune) };
}

/** Equip an inventory item; whatever was in that slot goes back to the inventory. */
export function equip(st: GameState, itemId: string, uid: string): Result {
  const item = st.loot.items.find((i) => i.id === itemId);
  if (!item) return 'That item isn’t in the inventory';
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return 'No such creature';
  const old = c.gear?.[item.slot];
  const { fresh: _f, ...clean } = item;
  const { creature, freed } = trimRunes({ ...c, gear: { ...c.gear, [item.slot]: clean } });
  const items = st.loot.items.filter((i) => i.id !== itemId);
  return {
    ...withCreature(st, uid, () => creature),
    loot: { ...st.loot, items: old ? [...items, old] : items, runes: [...st.loot.runes, ...freed] },
  };
}

export function unequip(st: GameState, uid: string, slot: GearSlot): Result {
  const c = st.roster.find((x) => x.uid === uid);
  const item = c?.gear?.[slot];
  if (!c || !item) return 'Nothing equipped there';
  const gear = { ...c.gear };
  delete gear[slot];
  const { creature, freed } = trimRunes({ ...c, gear });
  return {
    ...withCreature(st, uid, () => creature),
    loot: { ...st.loot, items: [...st.loot.items, item], runes: [...st.loot.runes, ...freed] },
  };
}

/** Everything a creature wears goes back to the inventory (before a release). */
export function stripCreature(st: GameState, uid: string): GameState {
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return st;
  const items = GEAR_SLOTS.map((s) => c.gear?.[s.id]).filter((x): x is GearItem => !!x);
  const runes = (c.runes ?? []).map((r) => r.rune);
  if (!items.length && !runes.length) return st;
  return {
    ...withCreature(st, uid, ({ gear: _g, runes: _r, ...rest }) => rest),
    loot: { ...st.loot, items: [...st.loot.items, ...items], runes: [...st.loot.runes, ...runes] },
  };
}

/** Abilities a rune can go into: every move but the auto-attack. */
export function runeTargets(c: OwnedCreature): string[] {
  return abilityMoves(blueprint(c.speciesId));
}

export function socketRune(st: GameState, runeId: string, uid: string, move: string): Result {
  const rune = st.loot.runes.find((x) => x.id === runeId);
  if (!rune) return 'That rune isn’t in the inventory';
  const c = st.roster.find((x) => x.uid === uid);
  if (!c) return 'No such creature';
  if (!runeTargets(c).includes(move)) return 'Runes go into abilities, not the auto-attack';
  const current = c.runes ?? [];
  const replaced = current.find((r) => r.move === move);
  if (!replaced && current.length >= socketsOf(c)) return socketsOf(c) ? 'No free rune socket' : 'Needs a Rare or Legendary item for a socket';
  const { fresh: _f, ...clean } = rune;
  const runes = [...current.filter((r) => r.move !== move), { move, rune: clean }];
  return {
    ...withCreature(st, uid, (x) => ({ ...x, runes })),
    loot: { ...st.loot, runes: [...st.loot.runes.filter((x) => x.id !== runeId), ...(replaced ? [replaced.rune] : [])] },
  };
}

export function unsocketRune(st: GameState, uid: string, move: string): Result {
  const c = st.roster.find((x) => x.uid === uid);
  const r = c?.runes?.find((x) => x.move === move);
  if (!c || !r) return 'No rune there';
  return {
    ...withCreature(st, uid, (x) => ({ ...x, runes: (x.runes ?? []).filter((y) => y.move !== move) })),
    loot: { ...st.loot, runes: [...st.loot.runes, r.rune] },
  };
}

// ---------------------------------------------------------------- Dust

export function salvageValue(item: Pick<GearItem, 'rarity'>): number {
  return DUST.salvage[item.rarity];
}

export function salvage(st: GameState, itemId: string): Result {
  const item = st.loot.items.find((i) => i.id === itemId);
  if (!item) return 'That item isn’t in the inventory';
  return { ...st, loot: { ...st.loot, items: st.loot.items.filter((i) => i.id !== itemId), dust: st.loot.dust + salvageValue(item) } };
}

export function salvageRune(st: GameState, runeId: string): Result {
  if (!st.loot.runes.some((x) => x.id === runeId)) return 'That rune isn’t in the inventory';
  return { ...st, loot: { ...st.loot, runes: st.loot.runes.filter((x) => x.id !== runeId), dust: st.loot.dust + DUST.rune } };
}

/** Where an item is: the inventory, or a creature's slot. */
function locate(st: GameState, itemId: string): { item: GearItem; uid?: string } | null {
  const inv = st.loot.items.find((i) => i.id === itemId);
  if (inv) return { item: inv };
  for (const c of st.roster) for (const s of GEAR_SLOTS) if (c.gear?.[s.id]?.id === itemId) return { item: c.gear[s.id]!, uid: c.uid };
  return null;
}

function replaceItem(st: GameState, where: { item: GearItem; uid?: string }, item: GearItem): GameState {
  if (!where.uid) return { ...st, loot: { ...st.loot, items: st.loot.items.map((i) => (i.id === item.id ? item : i)) } };
  return withCreature(st, where.uid, (c) => ({ ...c, gear: { ...c.gear, [item.slot]: item } }));
}

export function upgradeCost(item: Pick<GearItem, 'level'>): number | null {
  return item.level >= GEAR.maxLevel ? null : DUST.upgradeBase + DUST.upgradePerLevel * item.level;
}

/** +3 item levels for Dust: every line grows with it. */
export function upgrade(st: GameState, itemId: string): Result {
  const at = locate(st, itemId);
  if (!at) return 'No such item';
  const cost = upgradeCost(at.item);
  if (cost === null) return 'Already max level';
  if (st.loot.dust < cost) return `Needs ${cost} Dust`;
  const item = { ...at.item, level: clampLevel(at.item.level + DUST.upgradeLevels) };
  return replaceItem({ ...st, loot: { ...st.loot, dust: st.loot.dust - cost } }, at, item);
}

/**
 * Reroll one line for Dust. The main line keeps its kind of stat (ATK or MAG
 * on a weapon, say) and rolls both again; a secondary becomes a different stat.
 * Deterministic: the roll comes from the item id and how much Dust was spent so far.
 */
export function reroll(st: GameState, itemId: string, lineIndex: number): Result {
  const at = locate(st, itemId);
  if (!at) return 'No such item';
  const line = at.item.lines[lineIndex];
  if (!line) return 'No such line';
  if (st.loot.dust < DUST.reroll) return `Needs ${DUST.reroll} Dust`;
  const r: RngState = { rng: hashText(`${itemId}:${lineIndex}:${st.nextId}`) };
  const s = slotDef(at.item.slot);
  const taken = at.item.lines.filter((_, i) => i !== lineIndex).map((l) => l.stat);
  const free = (lineIndex === 0 ? s.main : s.secondary).filter((x) => !taken.includes(x));
  // A secondary line always changes stat when it can; the main line may keep its stat and just roll again.
  const pool = lineIndex === 0 || free.length <= 1 ? free : free.filter((x) => x !== line.stat);
  const stat = pool.length ? pool[nextInt(r, pool.length)] : line.stat;
  const lines = at.item.lines.map((l, i) => (i === lineIndex ? rollLine(r, stat) : l));
  const next = { ...st, nextId: st.nextId + 1, loot: { ...st.loot, dust: st.loot.dust - DUST.reroll } };
  return replaceItem(next, at, { ...at.item, lines });
}

function hashText(t: string): number {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h | 0;
}

// ---------------------------------------------------------------- the compare view

export type StatDelta = { stat: GearStatId; delta: number };
export type CompareRow = {
  uid: string;
  current?: GearItem;
  deltas: StatDelta[];
  /** Stats the item adds that this creature can't use (MAG on a physical attacker, say). */
  wasted: GearStatId[];
};

/** Which attack stats a creature actually uses: those of its moves. */
export function usesStat(c: OwnedCreature, stat: GearStatId): boolean {
  if (stat !== 'atk' && stat !== 'mag') return true;
  const sp = blueprint(c.speciesId);
  return sp.moves.some((id) => {
    const m = movesKind(id);
    return m === (stat === 'atk' ? 'physical' : 'elemental');
  });
}

function movesKind(id: string): 'physical' | 'elemental' | null {
  const m = moveDef(id);
  if (!m || (m.power <= 0 && !m.effects.some((e) => e.type === 'heal'))) return null;
  return m.effects.some((e) => e.type === 'heal') ? 'elemental' : m.kind;
}

/** The item against what each listed creature wears in that slot now. */
export function compare(st: GameState, item: GearItem, uids: string[]): CompareRow[] {
  const mine = itemStats(item);
  return uids.map((uid) => {
    const c = st.roster.find((x) => x.uid === uid)!;
    const current = c.gear?.[item.slot];
    const theirs = current ? itemStats(current) : {};
    const keys = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])] as GearStatId[];
    const order = Object.keys(STAT_SCALE) as GearStatId[];
    keys.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    const deltas = keys.map((stat) => ({ stat, delta: (mine[stat] ?? 0) - (theirs[stat] ?? 0) })).filter((d) => d.delta !== 0);
    return { uid, current, deltas, wasted: (Object.keys(mine) as GearStatId[]).filter((s) => !usesStat(c, s)) };
  });
}

/** A rough single number for sorting the compare list: useful stat gain, weighted by how much a point is worth. */
export function compareScore(row: CompareRow): number {
  const w: Record<GearStatId, number> = { hp: 0.2, atk: 1, mag: 1, def: 1, spd: 2, sc: 3, auto: 0.3 };
  return row.deltas.filter((d) => !row.wasted.includes(d.stat)).reduce((a, d) => a + d.delta * w[d.stat], 0);
}
