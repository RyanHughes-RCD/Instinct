// Dev check: the tutorial's 3rd fight loses with the starting layout and wins once fixed.
import { GUARD_HABIT, STARTERS } from '../src/data/onboarding';
import { runBattle } from '../src/sim/battle';
import { initialState } from '../src/game/store';
import { newGameWith, tutorialEnemies } from '../src/game/onboarding';
import { toInstances } from '../src/game/party';
import type { GameState } from '../src/game/store';
import { TUTORIAL_FIGHTS } from '../src/data/onboarding';

function play(st: GameState, i: number, seed: number) {
  return runBattle(toInstances(st.party, st.roster, st.unlocks), tutorialEnemies(i)!, seed, {}).winner;
}
for (const s of STARTERS) {
  const st = newGameWith(initialState(0), s, 0) as GameState;
  const fixed: GameState = {
    ...st,
    party: [{ uid: 'c1', cell: { row: s === 'mantiss' ? 1 : 2, col: 1 } }, { uid: 'c2', cell: { row: 0, col: 1 } }],
    roster: st.roster.map((c) => (c.uid === 'c2' ? { ...c, habits: [{ ...GUARD_HABIT }, ...c.habits] } : c)),
  };
  const moved: GameState = { ...fixed, roster: st.roster };
  const row: string[] = [];
  for (let i = 0; i < TUTORIAL_FIGHTS.length; i++) {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const w = (g: GameState) => seeds.filter((sd) => play(g, i, sd) === 'player').length;
    row.push(`f${i + 1}: asis ${w(st)}/8 moved ${w(moved)}/8 fixed ${w(fixed)}/8`);
  }
  console.log(s.padEnd(10), row.join(' | '));
}

// Whole tutorial run, HP carrying over: where does it end?
import { Store } from '../src/game/store';
for (const s of STARTERS) {
  const out: string[] = [];
  for (const fix of [false, true]) {
    for (const t0 of [0, 1e9, 2e9, 3e9]) {
      const store = new Store(initialState(t0));
      store.pickStarter(s, t0);
      if (fix) {
        store.place('c2', { row: 0, col: 0 });
        store.place('c1', { row: s === 'mantiss' ? 1 : 2, col: 1 });
        store.setHabits('c2', [{ ...GUARD_HABIT }, ...store.creature('c2')!.habits]);
      }
      store.startExpedition({ type: 'brutes', difficulty: 'novice', duo: false, autoRepeat: false }, t0);
      store.tick(t0 + 40 * 60_000);
      const e = store.state.expedition!;
      out.push(`${fix ? 'F' : 'A'}:${e.completed ? 'clear' : 'wipe@' + e.wipedOn} L${store.state.roster.map((c) => c.level).join('/')}`);
    }
  }
  console.log(s.padEnd(10), out.join(' '));
}
