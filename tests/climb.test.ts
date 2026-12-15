// Auto-repeat as a climb (DECISIONS.md "Overnight climb"): later laps are
// shuffled, tougher room sets with rare rest stops, HP carries over, and a
// night left on Novice ends in a wipe instead of rank 5 and level 20.
import { describe, expect, it } from 'vitest';
import { CLIMB, EXPEDITION, difficulty } from '../src/data/expeditions';
import { MAX_RANK, TAMER_XP, XP_GAP, xpGapMult } from '../src/data/progression';
import { instanceDef } from '../src/data/dungeons';
import type { CreatureInstance } from '../src/data/types';
import { lapRooms, maxHpOf, planEncounter, resolveNext, roomsOf, startExpedition, type ExpeditionState } from '../src/game/expedition';
import { overnight } from './overnightKit';

const T0 = Date.UTC(2026, 11, 13, 12, 0, 0);
const party: CreatureInstance[] = [
  { uid: 'a', speciesId: 'cragling', level: 12, cell: { row: 0, col: 1 }, habits: [] },
  { uid: 'b', speciesId: 'emberwyrm', level: 12, cell: { row: 2, col: 1 }, habits: [] },
];
const climb = (seed = 1, instance?: string, diff: 'novice' | 'veteran' = 'novice') =>
  startExpedition({ type: 'brutes', instance, difficulty: diff, duo: false, autoRepeat: true }, party, seed, T0) as ExpeditionState;

describe('lap room sets', () => {
  it('the first lap is the dungeon as written; a run without auto-repeat never changes', () => {
    const e = climb();
    expect(lapRooms(e, 0)).toEqual(roomsOf(e));
    expect(lapRooms({ ...e, autoRepeat: false }, 5)).toEqual(roomsOf(e));
  });

  it('later laps are seeded shuffles: same length, bosses in place, deterministic, different lap to lap', () => {
    const e = climb(7);
    const written = roomsOf(e);
    const laps = Array.from({ length: 40 }, (_, i) => lapRooms(e, i + 1));
    for (const lap of laps) {
      expect(lap).toHaveLength(written.length);
      written.forEach((r, i) => expect(lap[i].kind === 'boss').toBe(r.kind === 'boss'));
      expect(lap[0].kind).toBe('fight');
      expect(lap.filter((r) => r.kind === 'rest').length).toBeLessThanOrEqual(1);
    }
    expect(lapRooms(climb(7), 3)).toEqual(laps[2]);
    expect(new Set(laps.map((l) => l.map((r) => r.name).join())).size).toBeGreaterThan(20);
  });

  it('rest stops are rare and land at random rooms', () => {
    const laps = Array.from({ length: 400 }, (_, i) => lapRooms(climb(i), 1 + (i % 7)));
    const withRest = laps.filter((l) => l.some((r) => r.kind === 'rest'));
    expect(withRest.length / laps.length).toBeGreaterThan(CLIMB.restChance - 0.08);
    expect(withRest.length / laps.length).toBeLessThan(CLIMB.restChance + 0.08);
    expect(new Set(withRest.map((l) => l.findIndex((r) => r.kind === 'rest'))).size).toBeGreaterThan(4);
  });

  it('raid laps keep each wing to its own enemy type', () => {
    const raid = instanceDef('skyforge_bastion');
    const e = climb(3, raid.id, 'veteran');
    for (let lap = 1; lap < 10; lap++) {
      lapRooms(e, lap).forEach((r, i) => {
        if (r.kind === 'fight') expect(r.type).toBe(raid.rooms[i < 4 ? 0 : 9].type);
      });
    }
  });
});

describe('the climb gets harder', () => {
  it('enemy levels rise a level a lap up to the headroom, and HP and power keep growing', () => {
    const e = climb(5);
    const d = difficulty('novice');
    const len = roomsOf(e).length;
    const fightIn = (lap: number) => {
      const i = lapRooms(e, lap).findIndex((r) => r.kind === 'fight');
      return planEncounter(e, lap * len + i).enemies;
    };
    const top = d.levels[1] + CLIMB.levelHeadroom;
    expect(fightIn(0)[0].hpPct).toBeUndefined();
    expect(fightIn(1)[0].level).toBe(d.levels[0] + CLIMB.levelsPerLap);
    expect(Math.max(...fightIn(30).map((x) => x.level))).toBe(top);
    expect(fightIn(10)[0].hpPct!).toBeGreaterThan(fightIn(5)[0].hpPct!);
    expect(fightIn(10)[0].powerPct!).toBeGreaterThan(fightIn(5)[0].powerPct!);
    const boss = (lap: number) => planEncounter(e, lap * len + len - 1).enemies[0];
    expect(boss(4).hpPct!).toBeGreaterThan(boss(0).hpPct!);
    expect(boss(30).level).toBe(top);
  });

  it('HP carries between laps: the boss gives a breather, not a full heal', () => {
    let e = climb(1);
    for (let i = 0; i < EXPEDITION.slots - 1; i++) e = resolveNext(e).state;
    const before = { ...e.hp };
    e = resolveNext(e).state;
    expect(e.results.at(-1)!.kind).toBe('boss');
    for (const p of party) {
      const max = maxHpOf(p);
      expect(e.hp[p.uid]).toBeLessThanOrEqual(max);
      if (before[p.uid] === 0) expect(e.hp[p.uid]).toBe(0);
    }
  });
});

describe('rewards for farming easy fights', () => {
  it('XP falls off once a creature is well above the enemies', () => {
    expect(xpGapMult(-5)).toBe(1);
    expect(xpGapMult(XP_GAP.free)).toBe(1);
    expect(xpGapMult(XP_GAP.free + 1)).toBeLessThan(1);
    expect(xpGapMult(30)).toBe(XP_GAP.floor);
  });

  it('boss kills pay tamer XP for the first few kills a day', () => {
    const { store, summary } = overnight({ starter: 'mantiss', level: 6, hours: 7 });
    const kills = summary.results.filter((r) => r.kind === 'boss' && r.won).length;
    expect(kills).toBeGreaterThan(TAMER_XP.dailyBossKills);
    expect(store.state.tamer.xp).toBe(TAMER_XP.firstClear.novice + TAMER_XP.dailyBossKills * TAMER_XP.bossKill.novice);
  }, 60_000);
});

describe('overnight acceptance: 7 hours on Novice auto-repeat', () => {
  it('ends in a wipe, not rank 5 and level 20', () => {
    for (const start of [0, 7_777_777, 3 * 7_777_777]) {
      const { store, summary } = overnight({ starter: 'emberwyrm', level: 6, hours: 7, start });
      expect(summary.wiped).toBe(true);
      expect(summary.results.length).toBeLessThan(7 * 40);
      expect(summary.rank).toBeLessThanOrEqual(2);
      expect(summary.rank).toBeLessThan(MAX_RANK);
      for (const c of store.state.roster.slice(0, 2)) expect(c.level).toBeLessThanOrEqual(16);
      // Still a real climb: well past the first lap.
      expect(summary.runsCompleted).toBeGreaterThanOrEqual(4);
    }
  }, 60_000);
});
