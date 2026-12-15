// Onboarding: the starter pick, the scripted tutorial run and which coach tip
// to show next. Tips are derived from the game state, so they need no timers.

import { knownMoves } from '../data/spellpower';
import {
  COMPANION, START_CELLS, START_LEVEL, STARTER_HABIT, STARTERS, TIPS, TUTORIAL_FIGHTS, type TipId,
} from '../data/onboarding';
import { moveDef } from '../data/moves';
import { blueprint } from '../data/registry';
import type { CreatureInstance } from '../data/types';
import { refreshUnlocks } from './den';
import { clearedAt, shopOpen } from './progression';
import { defaultHabits, newCreature } from './roster';
import type { GameState } from './store';

export type Onboarding = {
  /** The starter species, once picked. */
  starter: string | null;
  /** The scripted first run's gate fight has been won. */
  tutorialDone: boolean;
  /** Tips the player has dismissed. */
  tips: string[];
};

export function isStarter(id: string): id is (typeof STARTERS)[number] {
  return (STARTERS as readonly string[]).includes(id);
}

/**
 * Give the player their starter and Cragling. The starter knows its own moves
 * from the start (they are added as single unlocks), so every starter has an attack.
 */
export function newGameWith(st: GameState, speciesId: string, now: number): GameState | string {
  if (!isStarter(speciesId)) return 'Pick one of the three starters';
  const sp = blueprint(speciesId);
  const starter = newCreature('c1', speciesId, START_LEVEL, 0, [{ ...STARTER_HABIT[speciesId] }]);
  const crag = newCreature('c2', COMPANION, START_LEVEL, 0, defaultHabits(blueprint(COMPANION), 1));
  const next: GameState = {
    ...st,
    createdAt: st.createdAt || now,
    lastSeenAt: now,
    roster: [starter, crag],
    party: [{ uid: 'c1', cell: { ...START_CELLS.starter } }, { uid: 'c2', cell: { ...START_CELLS.companion } }],
    extraUnlocks: [...new Set([...st.extraUnlocks, ...knownMoves(sp).filter((m) => moveDef(m))])].sort(),
    bestiary: { ...st.bestiary, [speciesId]: { seen: true, caught: true }, [COMPANION]: { seen: true, caught: true } },
    onboarding: { ...st.onboarding, starter: speciesId },
    nextId: Math.max(st.nextId, 3),
  };
  return refreshUnlocks(next);
}

/** The scripted enemies for a tutorial encounter, or null outside the script. */
export function tutorialEnemies(index: number): CreatureInstance[] | null {
  const fight = TUTORIAL_FIGHTS[index];
  if (!fight) return null;
  return fight.map((x, n) => ({
    uid: `e${index}-${n}`, speciesId: x.speciesId, level: x.level, cell: { ...x.cell },
    habits: (blueprint(x.speciesId).aiHabits ?? []).map((h) => ({ ...h })),
  }));
}

/** The coach tip that applies now, if the player hasn't dismissed it. Most urgent first. */
export function currentTip(st: GameState): TipId | null {
  const o = st.onboarding;
  if (!o.starter) return null;
  const want = (id: TipId, when: boolean) => when && !o.tips.includes(id);
  const e = st.expedition;
  const tutorialWipe = !!e?.tutorial && e.wipedOn !== undefined && !o.tutorialDone;
  const order: [TipId, boolean][] = [
    ['fix_fight3', tutorialWipe],
    ['first_wipe', !!e && e.wipedOn !== undefined && !tutorialWipe],
    ['veteran_clear', clearedAt(st.bossClears, 'veteran')],
    ['novice_clear', clearedAt(st.bossClears, 'novice')],
    ['shop_open', shopOpen(st.tamer.rank)],
    ['first_egg', st.eggs.length > 0],
    ['start_run', !e && !o.tutorialDone],
  ];
  for (const [id, when] of order) if (want(id, when)) return id;
  return null;
}

export function tipText(id: TipId) {
  return TIPS[id];
}
