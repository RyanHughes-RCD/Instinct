// M8: auto-attacks, spellpower over a whole expedition, and species passives.
import { describe, expect, it } from 'vitest';
import { DUMMY_PARTY } from '../src/data/practice';
import { SPECIES } from '../src/data/species';
import { SPELLPOWER, abilityMoves, attuneCost, autoMoveOf, moveSpCost } from '../src/data/spellpower';
import { moveDef } from '../src/data/moves';
import { attune } from '../src/game/den';
import { sandboxState } from '../src/game/dev';
import { planEncounter, resolveNext, spOf, startExpedition, type ExpeditionState } from '../src/game/expedition';
import { runBattle } from '../src/sim/battle';
import { evaluateHabits } from '../src/sim/habits';
import { createState, getStatus, spellCapOf } from '../src/sim/state';
import { h, mk } from './helpers';

describe('auto-attacks and abilities', () => {
  it('every species has an auto-attack that is a free, damaging move; supports auto-attack from range', () => {
    for (const sp of SPECIES) {
      const m = moveDef(autoMoveOf(sp))!;
      expect(m, sp.id).toBeDefined();
      expect(m.side, sp.id).toBe('enemy');
      expect(m.power, sp.id).toBeGreaterThan(0);
      expect(m.chargeTurns ?? 0, sp.id).toBe(0);
      if (sp.role === 'support') expect(m.range, `${sp.id} auto-attack`).toBe('ranged');
      for (const a of abilityMoves(sp)) expect(moveSpCost(a), `${sp.id} ${a}`).toBeGreaterThan(0);
    }
  });

  it('with no habit, a creature auto-attacks and spends nothing', () => {
    const r = runBattle([mk('w', 'emberwyrm', 2, 1)], DUMMY_PARTY, 3, { maxTicks: 60 });
    const mine = r.log.filter((e) => e.actorId === 'w');
    expect(mine.length).toBeGreaterThan(2);
    expect(mine.every((e) => e.action === 'flame_spit' && e.notes.includes('no habit matched → auto-attack'))).toBe(true);
    const c = r.finalState.combatants.find((x) => x.id === 'w')!;
    expect(c.sp).toBe(c.spMax);
  });

  it('abilities cost SP until it runs out, then the habit is skipped with a reason and the auto-attack fires', () => {
    const r = runBattle([mk('w', 'emberwyrm', 2, 1, [h('always', 'lowest_hp_enemy', 'inferno')], 1)], DUMMY_PARTY, 3, { maxTicks: 300 });
    const mine = r.log.filter((e) => e.actorId === 'w');
    // Spell capacity 10 at level 1: Kindled makes the first Inferno free, then 4 + 4, leaving 2.
    expect(mine.filter((e) => e.action === 'inferno' && e.notes.some((n) => n.includes('begins charging')))).toHaveLength(3);
    expect(mine.some((e) => e.notes.includes('Kindled: free cast'))).toBe(true);
    const skipped = mine.find((e) => e.habitsChecked[0]?.reason.includes('needs 4 SP, has 2'));
    expect(skipped).toBeDefined();
    expect(skipped!.action).toBe('flame_spit');
    expect(r.finalState.combatants.find((x) => x.id === 'w')!.sp).toBe(2);
  });

  it('self_sp_at_least gates a habit on what is left', () => {
    const s = createState([{ ...mk('w', 'emberwyrm', 2, 1, [h('self_sp_at_least', 'lowest_hp_enemy', 'inferno', 6)], 1), sp: 5 }], DUMMY_PARTY, 1);
    const w = s.combatants[0];
    expect(evaluateHabits(w, s).habitIndex).toBe(null);
    w.sp = 6;
    expect(evaluateHabits(w, s).habitIndex).toBe(0);
  });

  it('enemies have unlimited SP', () => {
    const s = createState([mk('a', 'cragling', 0, 1)], [mk('e', 'emberwyrm', 2, 1)], 1);
    expect(s.combatants.find((c) => c.id === 'e')!.spMax).toBe(SPELLPOWER.unlimited);
  });
});

describe('spell capacity', () => {
  it('comes from the sub-role, grows every 5 levels and with Attunement', () => {
    expect(spellCapOf({ speciesId: 'sporeling', level: 1 })).toBe(16);
    expect(spellCapOf({ speciesId: 'sporeling', level: 10 })).toBe(18);
    expect(spellCapOf({ speciesId: 'sporeling', level: 10, attune: 2 })).toBe(20);
    expect(spellCapOf({ speciesId: 'sporeling', level: 30, attune: 99 })).toBe(16 + 6 + SPELLPOWER.attuneMax);
    expect(spellCapOf({ speciesId: 'ironhide_behemoth', level: 12 })).toBe(SPELLPOWER.unlimited);
  });

  it('Attunement costs Seeds and stops at the max rank', () => {
    let st = sandboxState();
    st = { ...st, tamer: { ...st.tamer, seeds: 100_000 } };
    for (let i = 0; i < SPELLPOWER.attuneMax; i++) {
      const next = attune(st, 'c-sporeling');
      expect(typeof next).not.toBe('string');
      st = next as typeof st;
    }
    expect(st.roster.find((c) => c.uid === 'c-sporeling')!.attune).toBe(SPELLPOWER.attuneMax);
    expect(st.tamer.seeds).toBe(100_000 - [1, 2, 3, 4, 5].reduce((a, r) => a + SPELLPOWER.attuneCost * r, 0));
    expect(attune(st, 'c-sporeling')).toBe('Fully attuned');
    expect(attuneCost(SPELLPOWER.attuneMax)).toBe(null);
  });
});

describe('spellpower over an expedition', () => {
  const party = [
    mk('a', 'cragling', 0, 1, [], 12),
    mk('w', 'emberwyrm', 2, 1, [h('always', 'lowest_hp_enemy', 'inferno')], 12),
  ];
  const start = (seed = 1) => startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false }, party, seed, 0) as ExpeditionState;

  it('starts full, carries over between fights, and a win gives 1 back', () => {
    const e = start();
    expect(spOf(e, 'w')).toBe(spellCapOf(party[1]));
    const { state, result } = resolveNext(e);
    expect(result.won).toBe(true);
    // It cast at least one paid Inferno, so it ends below the cap even after the +1.
    expect(spOf(state, 'w')).toBeLessThan(spellCapOf(party[1]));
    expect(spOf(state, 'a')).toBe(spellCapOf(party[0]));
  });

  it('the Rest stop restores half of spell capacity', () => {
    let e = start();
    while (planEncounter(e, e.resolved).kind !== 'rest') e = resolveNext(e).state;
    e = { ...e, sp: { ...e.sp, w: 1 } };
    const after = resolveNext(e).state;
    const cap = spellCapOf(party[1]);
    expect(spOf(after, 'w')).toBe(Math.min(cap, 1 + Math.floor((cap * SPELLPOWER.restPct) / 100)));
  });

  it('an older run without SP data counts as full', () => {
    const e = { ...start(), sp: undefined };
    expect(spOf(e, 'w')).toBe(spellCapOf(party[1]));
    expect(() => resolveNext(e)).not.toThrow();
  });
});

describe('species passives', () => {
  it('every species has its own passive', () => {
    const seen = new Set<string>();
    for (const sp of SPECIES) {
      expect(sp.passive, sp.id).toBeDefined();
      const key = JSON.stringify(sp.passive!.effect);
      expect(seen.has(key), `${sp.id} duplicates ${key}`).toBe(false);
      seen.add(key);
    }
  });

  it('start-of-fight passives: Bedrock, Bramble Coat, Ambush', () => {
    const s = createState([mk('c', 'cragling', 0, 0), mk('b', 'bramblehorn', 0, 1), mk('m', 'mantiss', 0, 2)], DUMMY_PARTY, 1);
    const [c, b, m] = s.combatants;
    expect(getStatus(c, 'shielded')?.value).toBe(Math.floor(c.maxHp * 0.15));
    expect(getStatus(b, 'thorned')?.turns).toBe(3);
    expect(m.charge).toBe(60);
  });

  it('Calcified: Ribcrab is immune to Poisoned', () => {
    const r = runBattle([mk('r', 'ribcrab', 0, 1)], [mk('e', 'moldmaw', 0, 1, [h('always', 'nearest_enemy', 'rot_tusk')])], 4, { maxTicks: 120 });
    expect(r.log.some((e) => e.notes.some((n) => n.includes('immune to poisoned')))).toBe(true);
    expect(r.log.every((e) => e.results.every((x) => x.targetId !== 'r' || !x.statusesAdded.includes('poisoned')))).toBe(true);
  });

  it('Wellspring: Driplet’s auto-attacks refill an ally’s SP', () => {
    const party = [{ ...mk('w', 'emberwyrm', 2, 0), sp: 0 }, mk('d', 'driplet', 2, 2)];
    const r = runBattle(party, DUMMY_PARTY, 2, { maxTicks: 120 });
    expect(r.log.some((e) => e.notes.some((n) => n.startsWith('Wellspring')))).toBe(true);
    expect(r.finalState.combatants.find((c) => c.id === 'w')!.sp).toBeGreaterThan(0);
  });

  it('passives keep the battle deterministic', () => {
    // A party with many passives at once.
    const team = [mk('a', 'pyrrhox', 0, 0), mk('b', 'kettlebrute', 0, 1), mk('c', 'lunamoth', 2, 0), mk('d', 'lunahare', 2, 1), mk('e', 'stormote', 2, 2)];
    const ref = runBattle(team, DUMMY_PARTY, 9).log.map((e) => e.stateHash).join();
    for (let i = 0; i < 20; i++) expect(runBattle(team, DUMMY_PARTY, 9).log.map((e) => e.stateHash).join()).toBe(ref);
  });
});
