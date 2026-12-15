import { describe, expect, it } from 'vitest';
import { PRACTICE_FIGHTS } from '../src/data/practice';
import {
  actionOptions, conditionLabel, conditionOptions, fitTarget, paramChoices, targetOptions, validateHabit,
} from '../src/game/habitRules';
import { fitParty, partyWarnings, placeCreature, toInstances } from '../src/game/party';
import { startingParty, startingRoster } from '../src/game/roster';
import { sandboxState } from '../src/game/dev';
import { Store } from '../src/game/store';
import { CONDITIONS } from '../src/data/conditions';
import type { UnlockState } from '../src/game/unlocks';
import { runBattle } from '../src/sim/battle';
import { h } from './helpers';

const U = (stage: number, partySize = 3, gridCols: 3 | 4 = 3): UnlockState => ({ stage, partySize, gridCols });

describe('habit validation', () => {
  it('flags locked parts with the unlock that grants them', () => {
    const p = validateHabit('bramblehorn', { row: 0, col: 0 }, h('sunder_at_least', 'boss', 'taunt', 3), U(3));
    expect(p.some((x) => x.startsWith('Condition locked') && x.includes('Raid mechanics'))).toBe(true);
    expect(p.some((x) => x.startsWith('Target locked'))).toBe(true);
    expect(validateHabit('bramblehorn', { row: 0, col: 0 }, h('sunder_at_least', 'boss', 'taunt', 3), U(7))).toEqual([]);
  });

  it('flags role, side and Back-row problems', () => {
    expect(validateHabit('pyrrhox', null, h('always', 'enemy_frontline', 'taunt'), U(8))).toContain("Pyrrhox can't use Taunt");
    expect(validateHabit('sporeling', null, h('always', 'nearest_enemy', 'mend'), U(8))).toContain('Mend needs an ally target');
    expect(validateHabit('cragling', null, h('always', 'nearest_enemy', 'guard'), U(8))).toContain('Guard only targets itself');
    expect(validateHabit('cragling', { row: 2, col: 0 }, h('always', 'nearest_enemy', 'rock_slam'), U(8))[0]).toContain('Back row');
    expect(validateHabit('cragling', { row: 1, col: 0 }, h('always', 'nearest_enemy', 'rock_slam'), U(8))).toEqual([]);
  });

  it('checks params and paired targets', () => {
    expect(validateHabit('cragling', null, h('self_hp_below', 'self', 'guard', 37), U(8))).toContain('Pick a value for the condition');
    expect(validateHabit('wispwick', null, h('heard_signal', 'self', 'guard', 'open'), U(6))).toContain('Signal open is locked');
    expect(validateHabit('sporeling', null, h('always', 'ally_with_status', 'mend'), U(8))[0]).toContain('needs the condition');
  });

  it('pickers hide role-forbidden actions and put locked ones last', () => {
    const acts = actionOptions('pyrrhox', { row: 0, col: 0 }, U(2));
    expect(acts.map((a) => a.id)).not.toContain('taunt');
    expect(acts.map((a) => a.id)).not.toContain('cleanse');
    const states = acts.map((a) => a.state);
    expect(states.indexOf('locked')).toBeGreaterThan(states.lastIndexOf('ok'));
    const back = actionOptions('pyrrhox', { row: 2, col: 0 }, U(8));
    expect(back.find((a) => a.id === 'claw')?.state).toBe('invalid');
  });

  it('target picker greys out targets that do not fit the action', () => {
    const t = targetOptions(h('always', 'nearest_enemy', 'mend'), U(8));
    expect(t.find((x) => x.id === 'nearest_enemy')?.state).toBe('invalid');
    expect(t.find((x) => x.id === 'lowest_hp_ally')?.state).toBe('ok');
    expect(conditionOptions(U(1)).filter((c) => c.state === 'ok').map((c) => c.id)).toEqual(['always', 'self_hp_below', 'self_sp_at_least']);
  });

  it('fits the target after an action change', () => {
    expect(fitTarget(h('always', 'nearest_enemy', 'guard'), U(8))).toBe('self');
    expect(fitTarget(h('always', 'nearest_enemy', 'mend'), U(8))).toBe('lowest_hp_ally');
    expect(fitTarget(h('always', 'self', 'claw'), U(8))).toBe('nearest_enemy');
    expect(fitTarget(h('always', 'boss', 'taunt'), U(8))).toBe('boss');
  });

  it('labels read as sentences', () => {
    expect(conditionLabel('self_hp_below', 40)).toBe('My HP < 40%');
    expect(conditionLabel('ally_has_status', 'doom')).toBe('An ally has status Doom');
    expect(conditionLabel('turn_multiple', 3)).toBe('My turn number is a multiple of 3');
    const self = CONDITIONS.find((c) => c.id === 'self_hp_below')!;
    expect(paramChoices(self, U(8))).toHaveLength(17); // 10..90 step 5
  });
});

describe('grid editor rules', () => {
  const party = startingParty();

  it('moves, swaps, benches and enforces the party cap', () => {
    let r = placeCreature(party, 'c-cragling', { row: 0, col: 1 }, U(7));
    expect(r.party.find((p) => p.uid === 'c-cragling')!.cell).toEqual({ row: 0, col: 1 });
    r = placeCreature(r.party, 'c-cragling', { row: 0, col: 0 }, U(7)); // onto Bramblehorn: swap
    expect(r.party.find((p) => p.uid === 'c-bramblehorn')!.cell).toEqual({ row: 0, col: 1 });
    expect(placeCreature(r.party, 'c-pyrrhox', { row: 1, col: 1 }, U(7)).error).toContain('Party is full');
    const replaced = placeCreature(r.party, 'c-pyrrhox', { row: 0, col: 0 }, U(7)).party;
    expect(replaced.map((p) => p.uid)).toContain('c-pyrrhox');
    expect(replaced.map((p) => p.uid)).not.toContain('c-cragling');
    expect(placeCreature(party, 'c-cragling', { row: 0, col: 3 }, U(7)).error).toBe('That cell is locked');
    expect(placeCreature(party, 'c-cragling', { row: 0, col: 3 }, U(7, 3, 4)).error).toBeUndefined();
  });

  it('trims the party when limits shrink', () => {
    const wide = [...party, { uid: 'c-pyrrhox', cell: { row: 1, col: 3 } }];
    expect(fitParty(wide, U(7, 5, 3)).map((p) => p.uid)).not.toContain('c-pyrrhox');
    expect(fitParty(wide, U(7, 2, 4))).toHaveLength(2);
  });

  it('warns about common mistakes', () => {
    const roster = startingRoster();
    expect(partyWarnings(party, roster, U(7))).toContain("Cragling has 1 habit that can't fire here");
    const noFront = [{ uid: 'c-sporeling', cell: { row: 2, col: 0 } }, { uid: 'c-pyrrhox', cell: { row: 2, col: 1 } }];
    const w = partyWarnings(noFront, roster, U(7));
    expect(w[0]).toContain('No creature in the Front row');
    expect(w).toContain('Pyrrhox is in the Back row but only has melee moves');
  });

  it('switches off habits that cannot fire when building battle instances', () => {
    const inst = toInstances(party, startingRoster(), U(7));
    expect(inst.find((i) => i.uid === 'c-cragling')!.habits[0].enabled).toBe(false);
    expect(inst.find((i) => i.uid === 'c-bramblehorn')!.habits[0].enabled).toBe(true);
  });
});

describe('M2 acceptance: moving a creature Back → Front changes the fight', () => {
  it('Brute pair: default layout loses, Cragling in Front wins', () => {
    const store = new Store(sandboxState());
    const fight = PRACTICE_FIGHTS.find((f) => f.id === 'brute_pair')!;
    const run = () => runBattle(toInstances(store.state.party, store.state.roster, store.state.unlocks), fight.enemies, fight.seed);
    expect(run().winner).toBe('enemy');
    expect(store.place('c-cragling', { row: 0, col: 1 })).toBeNull();
    expect(run().winner).toBe('player');
  });

  it('changing a habit changes the fight', () => {
    const store = new Store(sandboxState());
    store.place('c-cragling', { row: 0, col: 1 });
    const fight = PRACTICE_FIGHTS.find((f) => f.id === 'brute_pair')!;
    const run = () => runBattle(toInstances(store.state.party, store.state.roster, store.state.unlocks), fight.enemies, fight.seed);
    const before = run();
    store.setHabits('c-cragling', [h('always', 'self', 'guard')]);
    const after = run();
    expect(after.log.at(-1)!.stateHash).not.toBe(before.log.at(-1)!.stateHash);
    expect(after.log.filter((e) => e.actorId === 'c-cragling' && e.action === 'guard').length).toBeGreaterThan(5);
  });
});

describe('battle frames', () => {
  it('records one frame per event plus the start, without changing the result', () => {
    const f = PRACTICE_FIGHTS[0];
    const inst = toInstances(startingParty(), startingRoster(), U(7));
    const plain = runBattle(inst, f.enemies, f.seed);
    const framed = runBattle(inst, f.enemies, f.seed, { frames: true });
    expect(framed.frames!.length).toBe(framed.log.length + 1);
    expect(framed.log.at(-1)!.stateHash).toBe(plain.log.at(-1)!.stateHash);
    expect(plain.frames).toBeUndefined();
    const last = framed.frames!.at(-1)!;
    for (const c of framed.finalState.combatants) expect(last.units.find((u) => u.id === c.id)!.hp).toBe(c.hp);
  });
});
