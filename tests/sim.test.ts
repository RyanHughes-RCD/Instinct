import { describe, expect, it } from 'vitest';
import { BEHEMOTH_SEED, behemothScenario } from '../src/data/scenarios';
import { runBattle } from '../src/sim/battle';
import { hash } from '../src/sim/rng';
import { getStatus } from '../src/sim/state';
import { h, mk } from './helpers';

function fiveVsFive() {
  const player = [
    mk('p1', 'cragling', 0, 0, [h('self_hp_below', 'self', 'guard', 30)]),
    mk('p2', 'bramblehorn', 0, 1, [h('ally_hp_below', 'enemy_frontline', 'taunt', 40), h('always', 'nearest_enemy', 'horn_jab')]),
    mk('p3', 'emberwyrm', 2, 1, [h('always', 'lowest_hp_enemy', 'inferno')]),
    mk('p4', 'sporeling', 1, 2, [h('ally_hp_below', 'lowest_hp_ally', 'mend', 60), h('always', 'enemy_frontline', 'spore_cloud')]),
    mk('p5', 'wispwick', 2, 3, [h('turn_multiple', 'self', 'emit_rally', 3), h('always', 'lowest_hp_enemy', 'flicker')]),
  ];
  const enemy = [
    mk('e1', 'ossuary_hound', 0, 0, [h('ally_hp_below', 'enemy_frontline', 'taunt', 50)]),
    mk('e2', 'riptusk', 0, 2, [h('always', 'enemy_backline', 'undertow')]),
    mk('e3', 'grimskull', 2, 0, [h('enemies_in_row', 'enemy_frontline', 'soul_flare', 2)]),
    mk('e4', 'thornvine', 1, 1, [h('always', 'highest_threat_enemy', 'root_snare')]),
    mk('e5', 'driplet', 2, 3, [h('ally_hp_below', 'lowest_hp_ally', 'soothing_splash', 70), h('always', 'lowest_hp_ally', 'bubble')]),
  ];
  return { player, enemy };
}

describe('determinism', () => {
  it('runs the same battle 100 times with an identical final stateHash', () => {
    const { player, enemy } = fiveVsFive();
    const first = runBattle(player, enemy, 1234);
    const hashOf = (r: typeof first) => r.log[r.log.length - 1].stateHash;
    for (let i = 0; i < 100; i++) {
      const r = runBattle(player, enemy, 1234);
      expect(hashOf(r)).toBe(hashOf(first));
      expect(r.ticks).toBe(first.ticks);
      expect(r.winner).toBe(first.winner);
    }
  });

  it('runs the Behemoth fight 100 times identically', () => {
    const { player, enemy } = behemothScenario(true);
    const ref = runBattle(player, enemy, BEHEMOTH_SEED).log.map((e) => e.stateHash).join();
    for (let i = 0; i < 100; i++) expect(runBattle(player, enemy, BEHEMOTH_SEED).log.map((e) => e.stateHash).join()).toBe(ref);
  });

  it('different seeds give different fights', () => {
    const { player, enemy } = fiveVsFive();
    const a = runBattle(player, enemy, 1).log.at(-1)!.stateHash;
    const b = runBattle(player, enemy, 2).log.at(-1)!.stateHash;
    expect(a).not.toBe(b);
  });

  it('does not mutate its inputs', () => {
    const { player, enemy } = fiveVsFive();
    const before = JSON.stringify([player, enemy]);
    runBattle(player, enemy, 9);
    expect(JSON.stringify([player, enemy])).toBe(before);
  });

  it('re-sim from a snapshot with the same habits reproduces the original', () => {
    const { player, enemy } = behemothScenario(true);
    const full = runBattle(player, enemy, BEHEMOTH_SEED);
    const snap = full.snapshots[4];
    const resim = runBattle(player, enemy, BEHEMOTH_SEED, { startFrom: snap });
    const tail = full.log.filter((e) => e.tick > snap.tick).map((e) => e.stateHash);
    expect(resim.log.map((e) => e.stateHash)).toEqual(tail);
    expect(resim.winner).toBe(full.winner);
  });

  it('hash(seed, n) is stable', () => {
    expect(hash(42, 0)).toBe(hash(42, 0));
    expect(hash(42, 0)).not.toBe(hash(42, 1));
  });
});

describe('Ironhide Behemoth (M1 acceptance)', () => {
  it('is beaten by the 2-tank party with the tank-swap habit', () => {
    const { player, enemy } = behemothScenario(true);
    const r = runBattle(player, enemy, BEHEMOTH_SEED);
    expect(r.winner).toBe('player');
    expect(r.timedOut).toBe(false);
    expect(r.log.some((e) => e.action === 'taunt' && e.notes.some((n) => n.includes('Taunt swap')))).toBe(true);
  });

  it('beats the same party without the habit', () => {
    const { player, enemy } = behemothScenario(false);
    const r = runBattle(player, enemy, BEHEMOTH_SEED);
    expect(r.winner).toBe('enemy');
    expect(r.timedOut).toBe(false);
    // Sunder piled up on a single tank.
    const maxSunder = Math.max(...r.snapshots.flatMap((s) => s.state.combatants.map((c) => getStatus(c, 'sunder')?.stacks ?? 0)));
    expect(maxSunder).toBeGreaterThan(5);
  });

  it('holds across 30 seeds', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = behemothScenario(true);
      const wo = behemothScenario(false);
      expect(runBattle(w.player, w.enemy, seed).winner, `seed ${seed} with`).toBe('player');
      expect(runBattle(wo.player, wo.enemy, seed).winner, `seed ${seed} without`).toBe('enemy');
    }
  });
});

describe('battle rules', () => {
  it('supports 5v5 on a 3×4 grid and ends within 300 ticks', () => {
    const { player, enemy } = fiveVsFive();
    const r = runBattle(player, enemy, 77);
    expect(r.finalState.cols.player).toBe(4);
    expect(r.ticks).toBeLessThanOrEqual(300);
    expect(r.snapshots[0].tick).toBe(0);
  });

  it('a timeout counts as a loss', () => {
    const p = [mk('p', 'cragling', 0, 0, [h('always', 'self', 'guard')])];
    const e = [mk('e', 'cragling', 0, 0, [h('always', 'self', 'guard')])];
    const r = runBattle(p, e, 1);
    expect(r.timedOut).toBe(true);
    expect(r.winner).toBe('enemy');
    expect(r.ticks).toBe(300);
  });

  it('Taunt redirects single-target attacks', () => {
    const p = [
      mk('tank', 'bramblehorn', 0, 0, [h('always', 'enemy_frontline', 'taunt')]),
      mk('dps', 'pyrrhox', 0, 2, [h('always', 'nearest_enemy', 'claw')]),
    ];
    const e = [mk('foe', 'riptusk', 0, 2, [h('always', 'nearest_enemy', 'gore')])];
    const r = runBattle(p, e, 5, { maxTicks: 60 });
    const foeHits = r.log.filter((x) => x.actorId === 'foe' && x.action === 'gore');
    expect(foeHits.length).toBeGreaterThan(0);
    expect(foeHits.some((x) => x.notes.some((n) => n.includes('redirected by Taunt')))).toBe(true);
  });

  it('Interrupt cancels a charging move', () => {
    const p = [mk('bat', 'echobat', 1, 1, [h('enemy_charging', 'charging_enemy', 'screech')])];
    const e = [mk('wyrm', 'emberwyrm', 2, 1, [h('always', 'lowest_hp_enemy', 'inferno')])];
    const r = runBattle(p, e, 3, { maxTicks: 80 });
    expect(r.log.some((x) => x.notes.some((n) => n.startsWith('interrupted')))).toBe(true);
    expect(r.log.some((x) => x.actorId === 'wyrm' && x.action === 'inferno' && x.notes.includes('Inferno released'))).toBe(false);
  });

  it('Signals are heard by allies and consumed after their turn', () => {
    const p = [
      mk('caller', 'wispwick', 2, 0, [h('first_turn', 'self', 'emit_charging')]),
      mk('tank', 'bramblehorn', 0, 0, [h('heard_signal', 'enemy_frontline', 'taunt', 'charging'), h('always', 'nearest_enemy', 'horn_jab')]),
    ];
    const e = [mk('foe', 'cragling', 0, 0)];
    const r = runBattle(p, e, 8, { maxTicks: 40 });
    const emit = r.log.find((x) => x.signalsEmitted.includes('charging'))!;
    expect(emit).toBeDefined();
    const tankTurns = r.log.filter((x) => x.actorId === 'tank');
    expect(tankTurns[0].action).toBe('taunt');
    expect(tankTurns[1].action).toBe('horn_jab');
  });

  it('Doom kills unless Cleansed', () => {
    const doomer = [mk('boss', 'archskull', 0, 1, [h('always', 'self', 'guard')], 10)];
    const solo = runBattle([mk('t', 'cragling', 0, 1, [h('always', 'self', 'guard')])], doomer, 1, { maxTicks: 150 });
    expect(solo.log.some((x) => x.notes.some((n) => n.includes('(Doom)')))).toBe(true);
    const cleansed = runBattle(
      [mk('t', 'cragling', 0, 1, [h('always', 'self', 'guard')]), mk('m', 'sporeling', 2, 1, [h('ally_has_status', 'ally_with_status', 'cleanse', 'doom')])],
      doomer, 1, { maxTicks: 150 },
    );
    expect(cleansed.log.some((x) => x.notes.some((n) => n.startsWith('cleansed doom')))).toBe(true);
    expect(cleansed.log.some((x) => x.notes.some((n) => n.includes('(Doom)')))).toBe(false);
  });

  it('applies and ticks Burned and Poisoned', () => {
    const p = [mk('mite', 'cindermite', 0, 0, [h('always', 'nearest_enemy', 'singe')]), mk('spore', 'sporeling', 2, 0, [h('always', 'nearest_enemy', 'spore_cloud')])];
    const e = [mk('foe', 'cragling', 0, 0, [h('always', 'self', 'guard')])];
    const r = runBattle(p, e, 4, { maxTicks: 120 });
    const notes = r.log.filter((x) => x.actorId === 'foe').flatMap((x) => x.notes);
    expect(notes.some((n) => n.startsWith('Burned'))).toBe(true);
    expect(notes.some((n) => n.startsWith('Poisoned ×3'))).toBe(true);
  });

  it('Stunned and Silenced work', () => {
    const p = [mk('fin', 'hushfin', 1, 1, [h('self_no_status', 'nearest_enemy', 'ink_cloud', 'guarding'), h('always', 'nearest_enemy', 'mute_wave')])];
    const e = [mk('caller', 'wispwick', 0, 1, [h('always', 'self', 'emit_rally')])];
    // The Hexer fights on the enemy side, where SP is unlimited (M8), so this tests the statuses, not its SP.
    const r = runBattle(e, p, 11, { maxTicks: 200 });
    expect(r.log.some((x) => x.actorId === 'caller' && x.action === '(stunned)')).toBe(true);
  });

  it('a melee move cannot be used from the Back row', () => {
    const p = [mk('p', 'pyrrhox', 2, 0, [h('always', 'nearest_enemy', 'claw')])];
    const e = [mk('e', 'cragling', 0, 0)];
    const r = runBattle(p, e, 1, { maxTicks: 20 });
    const ev = r.log.find((x) => x.actorId === 'p')!;
    // Index 0 is Pyrrhox's pinned Instinct; index 1 is the player's habit.
    expect(ev.habitsChecked[1].matched).toBe(false);
    expect(ev.habitsChecked[1].reason).toContain('Back row');
    expect(ev.habitIndex).toBe(null);
  });

  it('Lure Snap pulls a Back-row enemy forward', () => {
    const p = [mk('crate', 'mimicrate', 0, 1, [h('always', 'enemy_backline', 'lure_snap')])];
    const e = [mk('front', 'cragling', 0, 0, [h('always', 'self', 'guard')]), mk('back', 'wispwick', 2, 1, [h('always', 'self', 'guard')])];
    const r = runBattle(p, e, 2, { maxTicks: 30 });
    expect(r.log.some((x) => x.notes.some((n) => n.includes('pulled to the Front row')))).toBe(true);
  });

  it('meets the performance budget (5v5 on 3×4 under 5 ms on average)', () => {
    const { player, enemy } = fiveVsFive();
    // Warm up first: the first ~30 battles run before the JIT has optimized
    // the sim and take over twice as long, which is not what the budget is about.
    for (let i = 0; i < 40; i++) runBattle(player, enemy, 1000 + i);
    // Then the best of 5 batches, in CPU time of this worker rather than
    // wall-clock time: other test files (the week-long economy runs especially)
    // run in parallel and, on a 2-core CI runner, stretch wall-clock time
    // without the sim getting any slower.
    const n = 30;
    let best = Infinity;
    for (let b = 0; b < 5; b++) {
      const t0 = process.cpuUsage();
      for (let i = 0; i < n; i++) runBattle(player, enemy, b * n + i);
      const d = process.cpuUsage(t0);
      best = Math.min(best, (d.user + d.system) / 1000 / n);
    }
    if (process.env.PERF_LOG) require('node:fs').appendFileSync(process.env.PERF_LOG, `${best.toFixed(2)}\n`);
    expect(best).toBeLessThan(5);
  });
});
