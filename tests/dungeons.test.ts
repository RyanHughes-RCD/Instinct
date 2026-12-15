import { describe, expect, it } from 'vitest';
import { DUNGEONS, RAIDS, instanceDef } from '../src/data/dungeons';
import { ENEMY_TYPES, EXPEDITION, enemyType } from '../src/data/expeditions';
import type { CreatureInstance } from '../src/data/types';
import {
  bossesOf, encounterLabel, instanceOf, planEncounter, raidLock, resolveNext, roomsOf, startExpedition, type ExpeditionState,
} from '../src/game/expedition';
import { h } from './helpers';

const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);
const mk = (uid: string, speciesId: string, row: number, col: number, level: number, habits = [] as CreatureInstance['habits']): CreatureInstance =>
  ({ uid, speciesId, level, cell: { row, col }, habits });

describe('dungeons', () => {
  it('every MVP enemy type has a dungeon with the 9-room shape: rest 4th, boss last', () => {
    for (const t of ENEMY_TYPES.filter((x) => x.mvp)) {
      const d = DUNGEONS.find((x) => x.types[0] === t.id)!;
      expect(d, t.id).toBeDefined();
      expect(d.rooms).toHaveLength(EXPEDITION.slots);
      expect(d.rooms[EXPEDITION.restSlot].kind).toBe('rest');
      expect(d.rooms[EXPEDITION.bossSlot].kind).toBe('boss');
      expect(d.rooms.filter((r) => r.kind === 'boss')).toHaveLength(1);
      expect(bossesOf(d)).toEqual([t.bossId]);
    }
  });

  it('a run started by type alone (older saves) goes through that type’s dungeon', () => {
    const e = startExpedition({ type: 'undead', difficulty: 'novice', duo: false, autoRepeat: false }, [mk('a', 'cragling', 0, 1, 5)], 1, T0) as ExpeditionState;
    expect(instanceOf(e).id).toBe('ossuary_crypts');
    const legacy = { ...e, instance: undefined };
    expect(instanceOf(legacy).id).toBe('ossuary_crypts');
    expect(encounterLabel(e, 10)).toBe('Run 2 · Rat Warrens (2/9)');
  });
});

describe('raids', () => {
  it('chain two wings, each ending in its own boss, with rests between', () => {
    for (const r of RAIDS) {
      expect(r.types).toHaveLength(2);
      expect(bossesOf(r)).toEqual(r.types.map((t) => enemyType(t).bossId));
      expect(r.rooms.at(-1)!.kind).toBe('boss');
      expect(r.rooms.filter((x) => x.kind === 'rest').length).toBeGreaterThanOrEqual(2);
      expect(r.difficulties).not.toContain('novice');
    }
  });

  it('fill each wing’s rooms with that wing’s creatures and boss', () => {
    const raid = instanceDef('skyforge_bastion');
    const e = startExpedition({ type: 'brutes', instance: raid.id, difficulty: 'veteran', duo: false, autoRepeat: false }, [mk('a', 'cragling', 0, 1, 12)], 7, T0) as ExpeditionState;
    expect(e.bossId).toBe('starwyrm_oracle');
    raid.rooms.forEach((room, i) => {
      const plan = planEncounter(e, i);
      expect(plan.kind).toBe(room.kind);
      if (room.kind === 'rest') return expect(plan.enemies).toHaveLength(0);
      const t = enemyType(room.type!);
      const allowed = new Set([...t.table.map((x) => x.speciesId), t.bossId]);
      for (const en of plan.enemies) expect(allowed.has(en.speciesId), `${room.name}: ${en.speciesId}`).toBe(true);
      if (room.kind === 'boss') expect(plan.enemies.some((x) => x.speciesId === t.bossId)).toBe(true);
    });
    // Levels climb across the whole raid.
    const first = planEncounter(e, 0).enemies[0].level;
    const last = planEncounter(e, raid.rooms.length - 3).enemies[0].level;
    expect(last).toBeGreaterThan(first);
  });

  it('open only once both wings’ bosses are cleared on that difficulty', () => {
    const raid = instanceDef('sunken_ossuary');
    expect(raidLock(raid, 'veteran', {})).toMatch(/Hive Hollows and Ossuary Crypts/);
    expect(raidLock(raid, 'veteran', { broodmother: ['veteran'] })).toMatch(/Ossuary Crypts/);
    expect(raidLock(raid, 'veteran', { broodmother: ['veteran'], archskull: ['novice', 'veteran'] })).toBeNull();
    expect(raidLock(raid, 'heroic', { broodmother: ['veteran'], archskull: ['veteran'] })).not.toBeNull();
    expect(raidLock(raid, 'novice', {})).toMatch(/Veteran/);
    expect(raidLock(DUNGEONS[0], 'novice', {})).toBeNull();
    expect(startExpedition({ type: 'swarm', instance: raid.id, difficulty: 'novice', duo: false, autoRepeat: false }, [mk('a', 'cragling', 0, 1, 5)], 1, T0)).toMatch(/can't be run at Novice/);
  });

  it('a strong party clears a raid: each boss result names its boss, and the run ends after the last', () => {
    const heal = [h('ally_hp_below', 'lowest_hp_ally', 'mend', 70)];
    const party = [
      mk('a', 'cragling', 0, 1, 40, [h('sunder_at_least', 'boss', 'taunt', 3)]),
      mk('b', 'bramblehorn', 0, 0, 40, [h('sunder_at_least', 'boss', 'taunt', 3), h('always', 'nearest_enemy', 'horn_jab')]),
      mk('s', 'sporeling', 2, 1, 40, heal),
    ];
    let e = startExpedition({ type: 'brutes', instance: 'skyforge_bastion', difficulty: 'veteran', duo: false, autoRepeat: false }, party, 3, T0) as ExpeditionState;
    const n = roomsOf(e).length;
    const bosses: (string | undefined)[] = [];
    for (let i = 0; i < n && e.wipedOn === undefined; i++) {
      const step = resolveNext(e);
      e = step.state;
      if (step.result.kind === 'boss') bosses.push(step.result.bossId);
    }
    expect(e.wipedOn).toBeUndefined();
    expect(bosses).toEqual(['ironhide_behemoth', 'starwyrm_oracle']);
    expect(e.completed).toBe(true);
    expect(e.runsCompleted).toBe(1);
  });
});
