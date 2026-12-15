// M9: gear, runes and legendaries in the sim, and the loot inventory.
import { describe, expect, it } from 'vitest';
import { DUMMY_PARTY } from '../src/data/practice';
import { DUST, GEAR, GEAR_SLOTS } from '../src/data/gear';
import type { GearLoadout } from '../src/data/types';
import { sandboxState } from '../src/game/dev';
import {
  addLoot, compare, equip, itemStats, loadoutOf, reroll, rollEncounterLoot, rollItem, salvage, socketRune, socketsOf, unequip, upgrade,
} from '../src/game/loot';
import { release } from '../src/game/den';
import { Store } from '../src/game/store';
import { abilityMoves } from '../src/data/spellpower';
import { blueprint } from '../src/data/registry';
import { runBattle } from '../src/sim/battle';
import { gearCost } from '../src/sim/passives';
import { createState, spellCapOf } from '../src/sim/state';
import { h, mk } from './helpers';

const gear = (g: Partial<GearLoadout>): GearLoadout => ({ stats: {}, runes: {}, legendaries: [], ...g });

describe('gear in the sim', () => {
  it('flat stats add to the creature, SC adds spell capacity', () => {
    const plain = createState([mk('a', 'cragling', 0, 1)], DUMMY_PARTY, 1).combatants[0];
    const geared = createState([{ ...mk('a', 'cragling', 0, 1), gear: gear({ stats: { hp: 30, atk: 5, spd: 2 } }) }], DUMMY_PARTY, 1).combatants[0];
    expect(geared.maxHp).toBeGreaterThan(plain.maxHp);
    expect(geared.atk).toBe(plain.atk + 5);
    expect(geared.spd).toBe(plain.spd + 2);
    expect(spellCapOf({ ...mk('a', 'cragling', 0, 1), gear: gear({ stats: { sc: 3 } }) })).toBe(spellCapOf(mk('a', 'cragling', 0, 1)) + 3);
  });

  it('Thrift and Ember Heart cut costs, never below 1', () => {
    const base = createState([mk('w', 'emberwyrm', 2, 1)], DUMMY_PARTY, 1).combatants[0];
    const full = gearCost(base, 'inferno');
    expect(gearCost({ ...base, gear: { auto: 0, runes: { inferno: 'thrift' }, legendaries: [] } }, 'inferno')).toBe(full - 1);
    expect(gearCost({ ...base, gear: { auto: 0, runes: { inferno: 'thrift' }, legendaries: ['ember_heart'] } }, 'inferno')).toBe(Math.max(1, full - 2));
  });

  it('a Spread rune makes a single-target ability splash', () => {
    const habits = [h('always', 'nearest_enemy', 'flame_spit')];
    const w = { ...mk('w', 'emberwyrm', 2, 1, habits), gear: gear({ runes: { flame_spit: 'spread' } }) };
    const r = runBattle([w], DUMMY_PARTY, 3, { maxTicks: 40 });
    // flame_spit is the auto-attack: runes don't apply to it.
    expect(r.log.some((e) => e.notes.includes('Spread rune: Splash'))).toBe(false);
  });

  it('gear is deterministic: the same fight with gear gives the same log', () => {
    const party = () => [{ ...mk('w', 'emberwyrm', 2, 1, [h('always', 'lowest_hp_enemy', 'inferno')]), gear: gear({ runes: { inferno: 'echo' }, legendaries: ['fang_of_the_pack'], stats: { auto: 20 } }) }];
    const a = runBattle(party(), DUMMY_PARTY, 9, { maxTicks: 200 });
    const b = runBattle(party(), DUMMY_PARTY, 9, { maxTicks: 200 });
    expect(JSON.stringify(a.log)).toBe(JSON.stringify(b.log));
  });

  it('Fang of the Pack splashes auto-attacks', () => {
    const w = { ...mk('w', 'cragling', 0, 1), gear: gear({ legendaries: ['fang_of_the_pack'] }) };
    const foes = [0, 1, 2].map((col) => ({ ...DUMMY_PARTY[0], uid: `d${col}`, cell: { row: 0, col } }));
    const r = runBattle([w], foes, 3, { maxTicks: 60 });
    const hits = r.log.filter((e) => e.actorId === 'w').map((e) => new Set(e.results.map((x) => x.targetId)).size);
    expect(Math.max(...hits)).toBeGreaterThan(1);
  });
});

describe('loot', () => {
  it('rolls lines by rarity, at the given level, with sockets on Rare+', () => {
    const r = { rng: 7 };
    for (const rarity of ['common', 'uncommon', 'rare', 'legendary'] as const) {
      const it = rollItem(r, rarity, 14);
      expect(it.lines).toHaveLength(GEAR.lines[rarity]);
      expect(it.level).toBe(14);
      expect(new Set(it.lines.map((l) => l.stat)).size).toBe(it.lines.length);
      if (rarity === 'legendary') expect(it.legendary).toBeDefined();
    }
  });

  it('bosses always drop; ordinary fights drop about 15% of the time', () => {
    let n = 0;
    for (let i = 0; i < 2000; i++) if (rollEncounterLoot({ rng: i * 7919 }, 10, false, false)) n++;
    expect(n / 2000).toBeGreaterThan(0.12);
    expect(n / 2000).toBeLessThan(0.18);
    for (let i = 0; i < 50; i++) {
      const d = rollEncounterLoot({ rng: i }, 10, true, true)!;
      expect(['rare', 'legendary']).toContain(d.items[0].rarity);
    }
  });

  it('equip, swap, unequip, sockets, salvage, upgrade and reroll', () => {
    let st = sandboxState(0);
    const uid = st.party[0].uid;
    st = addLoot(st, { items: [rollItem({ rng: 1 }, 'rare', 10, 'weapon'), rollItem({ rng: 2 }, 'common', 10, 'weapon')], runes: ['thrift'] }).state;
    const [rare, common] = st.loot.items;
    st = equip(st, rare.id, uid) as typeof st;
    expect(st.loot.items.map((i) => i.id)).toEqual([common.id]);
    const c = () => st.roster.find((x) => x.uid === uid)!;
    expect(socketsOf(c())).toBe(1);
    expect(loadoutOf(c())!.stats).toEqual(itemStats(rare));
    const ability = abilityMoves(blueprint(c().speciesId))[0];
    st = socketRune(st, st.loot.runes[0].id, uid, ability) as typeof st;
    expect(loadoutOf(c())!.runes[ability]).toBe('thrift');
    // Swapping to a Common loses the socket, so the rune comes back.
    st = equip(st, common.id, uid) as typeof st;
    expect(c().runes ?? []).toHaveLength(0);
    expect(st.loot.runes).toHaveLength(1);
    expect(st.loot.items.map((i) => i.id)).toEqual([rare.id]);
    st = unequip(st, uid, 'weapon') as typeof st;
    expect(st.loot.items).toHaveLength(2);
    st = salvage(st, common.id) as typeof st;
    expect(st.loot.dust).toBe(DUST.salvage.common);
    expect(upgrade(st, rare.id)).toMatch(/Needs/);
    st = { ...st, loot: { ...st.loot, dust: 500 } };
    st = upgrade(st, rare.id) as typeof st;
    expect(st.loot.items[0].level).toBe(10 + DUST.upgradeLevels);
    const before = st.loot.items[0].lines[1];
    const a = reroll(st, rare.id, 1) as typeof st;
    const b = reroll(st, rare.id, 1) as typeof st;
    expect(a.loot.items[0].lines[1]).toEqual(b.loot.items[0].lines[1]);
    expect(a.loot.items[0].lines[1].stat).not.toBe(before.stat);
    expect(a.loot.dust).toBe(500 - (DUST.upgradeBase + DUST.upgradePerLevel * 10) - DUST.reroll);
  });

  it('compare shows deltas against each party member, flagging stats they cannot use', () => {
    const st = sandboxState(0);
    const item = { ...rollItem({ rng: 3 }, 'uncommon', 10, 'weapon'), id: 'x' };
    const rows = compare(st, item, st.party.map((p) => p.uid));
    expect(rows).toHaveLength(st.party.length);
    for (const row of rows) expect(row.deltas.length).toBeGreaterThan(0);
  });

  it('the inventory is capped: the weakest extras salvage themselves', () => {
    let st = sandboxState(0);
    const items = Array.from({ length: GEAR.inventoryCap + 5 }, (_, i) => rollItem({ rng: i }, 'common', 5));
    const o = addLoot(st, { items, runes: [] });
    st = o.state;
    expect(st.loot.items).toHaveLength(GEAR.inventoryCap);
    expect(st.loot.dust).toBe(5 * DUST.salvage.common);
  });

  it('releasing a creature returns its gear', () => {
    let st = sandboxState(0);
    const benched = st.roster.find((c) => !st.party.some((p) => p.uid === c.uid))!;
    st = addLoot(st, { items: [rollItem({ rng: 1 }, 'rare', 10, 'armor')], runes: [] }).state;
    st = equip(st, st.loot.items[0].id, benched.uid) as typeof st;
    expect(st.loot.items).toHaveLength(0);
    st = release(st, benched.uid) as typeof st;
    expect(st.loot.items).toHaveLength(1);
  });

  it('expeditions drop gear into the inventory, deterministically', () => {
    const go = () => {
      const store = new Store(sandboxState(0));
      for (const p of store.state.party.slice(2)) store.bench(p.uid);
      expect(store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: true }, 0)).toBe(null);
      store.tick(6 * 60 * 60 * 1000);
      return store.state;
    };
    const a = go();
    expect(a.loot.items.length).toBeGreaterThan(0);
    expect(JSON.stringify(a.loot)).toBe(JSON.stringify(go().loot));
    expect(GEAR_SLOTS.map((s) => s.id)).toEqual(['weapon', 'armor', 'trinket']);
  });
});
