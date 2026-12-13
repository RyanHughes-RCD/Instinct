// Onboarding (DESIGN.md "Progression → Onboarding curve"): starters, the
// scripted first run and the coach tips that point at the next fix.

import type { Cell, Habit } from './types';

export const STARTERS = ['emberwyrm', 'sporeling', 'mantiss'] as const;
export const COMPANION = 'cragling';
export const START_LEVEL = 3;

/** The starter's one habit: always → nearest enemy → its first attack. */
export const STARTER_HABIT: Record<(typeof STARTERS)[number], Habit> = {
  emberwyrm: { condition: 'always', target: 'nearest_enemy', action: 'flame_spit', enabled: true },
  sporeling: { condition: 'always', target: 'nearest_enemy', action: 'spore_cloud', enabled: true },
  mantiss: { condition: 'always', target: 'nearest_enemy', action: 'scythe_dash', enabled: true },
};

/**
 * Starting layout: the starter in Front, Cragling in the Back row on purpose.
 * Cragling's attack is melee, so it can't fight from there; moving it to the
 * Front is the first fix the tutorial asks for.
 */
export const START_CELLS: { starter: Cell; companion: Cell } = {
  starter: { row: 0, col: 1 },
  companion: { row: 2, col: 1 },
};

/** The habit the coach suggests for Cragling. */
export const GUARD_HABIT: Habit = { condition: 'self_hp_below', param: 50, target: 'self', action: 'guard', enabled: true };

export type ScriptedEnemy = { speciesId: string; level: number; cell: Cell };

/**
 * The first three fights of the tutorial run (Novice, any type). Fights 1–2
 * are easy; fight 3 can't be won with the starting layout, and is won once
 * Cragling stands in Front with a Guard habit.
 */
export const TUTORIAL_FIGHTS: ScriptedEnemy[][] = [
  [{ speciesId: 'cliff_raptor', level: 1, cell: { row: 0, col: 1 } }],
  [{ speciesId: 'broodling', level: 1, cell: { row: 0, col: 1 } }],
  [{ speciesId: 'magma_boar', level: 4, cell: { row: 0, col: 1 } }, { speciesId: 'cliff_raptor', level: 3, cell: { row: 0, col: 0 } }],
];
/** Winning this encounter index ends the tutorial. */
export const TUTORIAL_GATE = TUTORIAL_FIGHTS.length - 1;

export type TipId = 'start_run' | 'fix_fight3' | 'first_wipe' | 'first_egg' | 'novice_clear' | 'veteran_clear' | 'shop_open';

export const TIPS: Record<TipId, { title: string; text: string }> = {
  start_run: {
    title: 'Your first expedition',
    text: 'Open the Map and start a Novice run. Your creatures fight on their own, using their habits.',
  },
  fix_fight3: {
    title: 'That fight was too much',
    text: 'Cragling can’t attack from the Back row: its Rock Slam is melee. On the Party tab, drag Cragling to the Front row and your starter behind it (the middle row if it fights in melee, like Mantiss). Then tap Cragling and change its habit to “My HP < 50% → Itself → Guard” (tap each part to change it). When no habit fits, it still attacks.',
  },
  first_wipe: {
    title: 'Watch what went wrong',
    text: 'Open the replay from the wipe card. Tap a creature that fainted and press “Why?”, then edit its habits right there and re-sim from that moment to test the fix.',
  },
  first_egg: {
    title: 'You found an egg',
    text: 'Eggs go to the Den. Preview the creature in a quick fight, then hatch it in the Hatchery.',
  },
  novice_clear: {
    title: 'Healing unlocked',
    text: 'Healing moves and the “Lowest-HP ally” target are open now. A Mender with “Any ally’s HP < 60% → Lowest-HP ally → Mend” keeps runs going.',
  },
  veteran_clear: {
    title: 'Party size 3 and Taunt',
    text: 'Add a third creature. Then give your tank the classic: “Any ally’s HP < 30% → Enemy frontline → Taunt”, so it pulls hits off a dying friend.',
  },
  shop_open: {
    title: 'The Unlock Shop is open',
    text: 'On the Tamer tab, spend Seeds on finer thresholds and a few early unlocks.',
  },
};
