import { describe, expect, it } from 'vitest';
import { canUseAction, evaluateHabits } from '../src/sim/habits';
import { byId, createState } from '../src/sim/state';
import { h, mk } from './helpers';

function setup() {
  const s = createState(
    [
      mk('tank', 'bramblehorn', 0, 0, [h('sunder_at_least', 'boss', 'taunt', 3), h('always', 'nearest_enemy', 'horn_jab')]),
      mk('crag', 'cragling', 0, 1, []),
      mk('heal', 'sporeling', 2, 1, [h('ally_hp_below', 'lowest_hp_ally', 'mend', 50), h('always', 'nearest_enemy', 'spore_cloud')]),
    ],
    [mk('boss', 'ironhide_behemoth', 0, 0, [h('always', 'nearest_enemy', 'crushing_blow')])],
    1,
  );
  return s;
}

describe('evaluateHabits', () => {
  it('fires the first habit whose condition is true and whose target exists', () => {
    const s = setup();
    const d = evaluateHabits(byId(s, 'tank')!, s);
    expect(d.habitIndex).toBe(1);
    expect(d.action).toBe('horn_jab');
    expect(d.targetIds).toEqual(['boss']);
    expect(d.checked[0]).toMatchObject({ index: 0, matched: false });
    expect(d.checked[0].reason).toBe('sunder_at_least 3: false (most on another ally 0)');
  });

  it('sunder_at_least only counts other allies', () => {
    const s = setup();
    const tank = byId(s, 'tank')!;
    tank.statuses.push({ id: 'sunder', turns: null, stacks: 4, value: 0 });
    expect(evaluateHabits(tank, s).action).toBe('horn_jab');
    byId(s, 'crag')!.statuses.push({ id: 'sunder', turns: null, stacks: 3, value: 0 });
    const d = evaluateHabits(tank, s);
    expect(d.action).toBe('taunt');
    expect(d.targetIds).toEqual(['boss']);
  });

  it('uses the healer habit only below the threshold, with reasons', () => {
    const s = setup();
    const heal = byId(s, 'heal')!;
    let d = evaluateHabits(heal, s);
    expect(d.action).toBe('spore_cloud');
    expect(d.checked[0].reason).toBe('ally_hp_below 50: false (lowest ally 100%)');
    const crag = byId(s, 'crag')!;
    crag.hp = Math.floor(crag.maxHp * 0.3);
    d = evaluateHabits(heal, s);
    expect(d.action).toBe('mend');
    expect(d.targetIds).toEqual(['crag']);
  });

  it('pins the Instinct on top', () => {
    const s = setup();
    const crag = byId(s, 'crag')!;
    expect(crag.instinctCount).toBe(1);
    crag.turn = 1;
    expect(evaluateHabits(crag, s).action).toBe('guard');
    crag.turn = 2;
    const d = evaluateHabits(crag, s);
    expect(d.habitIndex).toBe(null);
    expect(d.notes).toContain('no habit matched → auto-attack');
    expect(d.action).toBe('rock_slam');
  });

  it('limits habits to the species slot cap', () => {
    const many = Array.from({ length: 6 }, () => h('always', 'self', 'guard'));
    const s = createState([mk('c', 'cragling', 0, 0, many), mk('b', 'bramblehorn', 0, 1, many)], [mk('e', 'riptusk', 0, 0)], 1);
    expect(byId(s, 'c')!.habits).toHaveLength(2); // Instinct + 1
    expect(byId(s, 'b')!.habits).toHaveLength(3);
  });

  it('skips disabled habits', () => {
    const s = setup();
    const tank = byId(s, 'tank')!;
    tank.habits[1].enabled = false;
    const d = evaluateHabits(tank, s);
    expect(d.checked[1].reason).toBe('disabled');
    expect(d.habitIndex).toBe(null);
  });

  it('enforces role permissions on shared actions', () => {
    const s = createState(
      [mk('dps', 'pyrrhox', 0, 0, [h('always', 'enemy_frontline', 'taunt')]), mk('w', 'ossuary_hound', 0, 1), mk('m', 'sporeling', 2, 0)],
      [mk('e', 'riptusk', 0, 0)],
      1,
    );
    const dps = byId(s, 'dps')!;
    expect(canUseAction(dps, 'taunt')).toBe(false);
    expect(canUseAction(byId(s, 'w')!, 'shield')).toBe(true);
    expect(canUseAction(byId(s, 'm')!, 'cleanse')).toBe(true);
    expect(canUseAction(dps, 'cleanse')).toBe(false);
    expect(evaluateHabits(dps, s).checked[1].reason).toContain("can't use taunt");
  });

  it('rejects mismatched targets', () => {
    const s = createState(
      [mk('m', 'sporeling', 1, 0, [h('always', 'nearest_enemy', 'mend'), h('always', 'self', 'taunt')])],
      [mk('e', 'riptusk', 0, 0)],
      1,
    );
    const d = evaluateHabits(byId(s, 'm')!, s);
    expect(d.checked[0].reason).toContain('needs an ally target');
    expect(d.checked[1].reason).toContain("can't use taunt");
  });

  it('heard_signal is ignored while Silenced', () => {
    const s = setup();
    const tank = byId(s, 'tank')!;
    tank.habits = [h('heard_signal', 'enemy_frontline', 'taunt', 'rally')];
    tank.heard = [{ signal: 'rally', senderId: 'heal' }];
    expect(evaluateHabits(tank, s).action).toBe('taunt');
    tank.statuses.push({ id: 'silenced', turns: 2, stacks: 1, value: 0 });
    const d = evaluateHabits(tank, s);
    expect(d.action).not.toBe('taunt');
    expect(d.checked[0].reason).toContain('Silenced');
  });

  it('Mimic copies the most recent ally habit', () => {
    const s = createState(
      [mk('crate', 'mimicrate', 0, 0, [h('self_hp_below', 'self', 'guard', 10)]), mk('tank', 'bramblehorn', 0, 1)],
      [mk('e', 'riptusk', 0, 0)],
      1,
    );
    s.lastFired.player = { habit: h('always', 'nearest_enemy', 'horn_jab'), actorId: 'tank' };
    const d = evaluateHabits(byId(s, 'crate')!, s);
    expect(d.action).toBe('chomp');
    expect(d.notes).toContain('Mimic copied an ally habit');
  });

  it('evaluation is pure', () => {
    const s = setup();
    const before = JSON.stringify(s);
    evaluateHabits(byId(s, 'tank')!, s);
    evaluateHabits(byId(s, 'heal')!, s);
    expect(JSON.stringify(s)).toBe(before);
  });
});
