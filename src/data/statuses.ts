import type { StatusId } from './types';

export type StatusDef = {
  id: StatusId;
  name: string;
  /** Default duration in the affected creature's turns; undefined = until removed. */
  turns?: number;
  negative: boolean;
  /** Cleanse removes negative statuses in this priority order (lower first). */
  cleansePriority?: number;
  description: string;
};

export const STATUSES: StatusDef[] = [
  { id: 'guarding', name: 'Guarding', turns: 1, negative: false, description: 'Takes 50% damage until its next turn' },
  { id: 'taunting', name: 'Taunting', turns: 2, negative: false, description: 'Enemy single-target attacks must target this creature' },
  { id: 'shielded', name: 'Shielded', negative: false, description: 'Absorbs the next X damage' },
  { id: 'burned', name: 'Burned', turns: 3, negative: true, cleansePriority: 3, description: 'Takes 6% max HP at the start of its turn' },
  { id: 'poisoned', name: 'Poisoned', turns: 4, negative: true, cleansePriority: 4, description: 'Takes 4% max HP per turn, stacking up to 3 times' },
  { id: 'rooted', name: 'Rooted', turns: 2, negative: true, cleansePriority: 6, description: 'Cannot Swap; SPD −30%' },
  { id: 'stunned', name: 'Stunned', turns: 1, negative: true, cleansePriority: 2, description: 'Skips its next action' },
  { id: 'silenced', name: 'Silenced', turns: 2, negative: true, cleansePriority: 5, description: 'Cannot emit Signals; ignores habits that check Signals' },
  { id: 'charging', name: 'Charging', negative: false, description: 'Locked into a multi-turn move; can be interrupted' },
  { id: 'sunder', name: 'Sunder', negative: true, cleansePriority: 7, description: '+15% damage taken per stack; cleared by a Taunt swap' },
  { id: 'doom', name: 'Doom', turns: 3, negative: true, cleansePriority: 1, description: 'Dies when the timer ends unless Cleansed' },
  { id: 'exposed', name: 'Exposed', turns: 2, negative: true, cleansePriority: 8, description: 'Takes +50% damage' },
  { id: 'rallied', name: 'Rallied', turns: 2, negative: false, description: '+15% ATK and MAG' },
  { id: 'thorned', name: 'Thorned', turns: 2, negative: false, description: 'Melee attackers take 25% of the damage back' },
];

export const STATUS_NUMBERS = {
  guardingTaken: 0.5,
  burnedPct: 0.06,
  poisonedPct: 0.04,
  poisonMaxStacks: 3,
  rootedSpd: 0.3,
  sunderPerStack: 0.15,
  exposedTaken: 0.5,
  ralliedAtk: 0.15,
  thornsReflect: 0.25,
  /** Percent-of-max-HP damage over time uses min(maxHp, this), so DoTs don't melt bosses. */
  dotHpCap: 120,
};

export function statusDef(id: StatusId): StatusDef {
  const d = STATUSES.find((s) => s.id === id);
  if (!d) throw new Error(`Unknown status ${id}`);
  return d;
}
