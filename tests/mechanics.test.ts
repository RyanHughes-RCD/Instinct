import { describe, expect, it } from 'vitest';
import { runBattle } from '../src/sim/battle';
import { createState } from '../src/sim/state';
import { h, mk } from './helpers';

const notes = (r: ReturnType<typeof runBattle>) => r.log.flatMap((e) => e.notes);

describe('M3 enemy mechanics', () => {
  it('Undead rise once at 50% HP', () => {
    const r = runBattle([mk('a', 'cragling', 0, 1, [], 14)], [mk('r', 'bone_rat', 0, 1, [], 4)], 11);
    expect(notes(r).some((n) => n.includes('rose again'))).toBe(true);
    const rat = r.finalState.combatants.find((c) => c.id === 'r')!;
    expect(rat.revived).toBe(true);
  });

  it('Radiant damage stops the revive', () => {
    const r = runBattle([mk('w', 'wispwick', 2, 1, [h('always', 'lowest_hp_enemy', 'flicker')], 14)], [mk('r', 'bone_rat', 0, 1, [], 4)], 11);
    expect(notes(r).some((n) => n.includes("finished with Radiant and can't revive"))).toBe(true);
    expect(notes(r).some((n) => n.includes('rose again'))).toBe(false);
  });

  it('the Broodmother spawns Broodlings on a schedule, deterministically', () => {
    const party = [mk('a', 'cragling', 0, 1, [], 12), mk('s', 'sporeling', 2, 1, [h('ally_hp_below', 'lowest_hp_ally', 'mend', 70)], 12)];
    const a = runBattle(party, [mk('b', 'broodmother', 0, 0, [], 8)], 5);
    const b = runBattle(party, [mk('b', 'broodmother', 0, 0, [], 8)], 5);
    const spawned = a.finalState.combatants.filter((c) => c.id.startsWith('b~'));
    expect(spawned.length).toBeGreaterThan(0);
    expect(spawned.every((c) => c.speciesId === 'broodling')).toBe(true);
    expect(a.log.at(-1)!.stateHash).toBe(b.log.at(-1)!.stateHash);
  });

  it('carried HP and fainted creatures enter the next fight as they left the last', () => {
    const s = createState([{ ...mk('a', 'cragling', 0, 1), hp: 17 }], [mk('x', 'training_dummy', 0, 1)], 1);
    expect(s.combatants.find((c) => c.id === 'a')!.hp).toBe(17);
    const big = createState([{ ...mk('a', 'cragling', 0, 1), hp: 99999 }], [mk('x', 'training_dummy', 0, 1)], 1);
    const a = big.combatants.find((c) => c.id === 'a')!;
    expect(a.hp).toBe(a.maxHp);
  });

  it('boss HP percent scales max HP', () => {
    const full = createState([mk('a', 'cragling', 0, 1)], [mk('b', 'ironhide_behemoth', 0, 0, [], 12)], 1);
    const less = createState([mk('a', 'cragling', 0, 1)], [{ ...mk('b', 'ironhide_behemoth', 0, 0, [], 12), hpPct: 80 }], 1);
    const hp = (s: typeof full) => s.combatants.find((c) => c.id === 'b')!.maxHp;
    expect(hp(less)).toBe(Math.floor((hp(full) * 80) / 100));
  });
});

describe('Mythic affixes', () => {
  const party = [mk('a', 'cragling', 0, 1, [], 12), mk('s', 'sporeling', 2, 1, [h('ally_hp_below', 'lowest_hp_ally', 'mend', 90)], 12)];
  const enemies = [mk('x', 'magma_boar', 0, 1, [], 12), mk('y', 'ironback_ram', 0, 0, [], 12)];

  it('Warded gives enemies a starting Shield', () => {
    const s = createState(party, enemies, 1, { enemyShield: 20 });
    for (const c of s.combatants.filter((c) => c.side === 'enemy')) {
      expect(c.statuses.find((x) => x.id === 'shielded')?.value).toBe(20);
    }
    // Only the enemy side is Warded; a player creature's own start-of-fight passive (Bedrock) is separate.
    for (const c of s.combatants.filter((c) => c.side === 'player')) {
      expect(c.statuses.filter((x) => x.value === 20)).toHaveLength(0);
      if (c.passive?.type !== 'start_shield' && c.passive?.type !== 'start_status') expect(c.statuses).toHaveLength(0);
    }
  });

  it('Crumbling caps healing on the party at 80%', () => {
    const r = runBattle(party, enemies, 3, { rules: { healCapPct: 80 }, frames: true });
    let heals = 0;
    r.log.forEach((ev, i) => {
      for (const t of ev.results) {
        const u = r.frames![i + 1].units.find((x) => x.id === t.targetId)!;
        if (u.id.length === 1 && 'as'.includes(u.id) && t.hpDelta > 0) {
          heals++;
          expect(u.hp).toBeLessThanOrEqual(Math.floor(u.maxHp * 0.8));
        }
      }
    });
    expect(heals).toBeGreaterThan(0);
  });

  it('Frenzied changes the fight and stays deterministic', () => {
    const plain = runBattle(party, enemies, 3);
    const a = runBattle(party, enemies, 3, { rules: { frenzied: true } });
    const b = runBattle(party, enemies, 3, { rules: { frenzied: true } });
    expect(a.log.at(-1)!.stateHash).toBe(b.log.at(-1)!.stateHash);
    expect(a.log.map((e) => e.stateHash)).not.toEqual(plain.log.map((e) => e.stateHash));
  });
});
