import type { SharedActionId } from './types';

export type SharedActionDef = { id: SharedActionId; name: string; stage: number; description: string };

/** Shared actions with the unlock stage that grants each (see unlocks.ts). */
export const SHARED_ACTIONS: SharedActionDef[] = [
  { id: 'guard', name: 'Guard', stage: 1, description: 'Take 50% damage until my next turn' },
  { id: 'swap', name: 'Swap', stage: 2, description: 'Step back a row, or trade places with an adjacent ally' },
  { id: 'taunt', name: 'Taunt', stage: 3, description: 'Force the targets to attack me' },
  { id: 'cleanse', name: 'Cleanse', stage: 4, description: 'Remove one negative status' },
  { id: 'shield', name: 'Shield', stage: 5, description: 'Absorb the next 15 damage' },
  { id: 'wait', name: 'Wait', stage: 5, description: 'Skip, keeping 50 charge' },
  { id: 'emit_rally', name: 'Emit Rally', stage: 6, description: 'Signal Rally to allies' },
  { id: 'emit_charging', name: 'Emit Charging', stage: 6, description: 'Signal Charging to allies' },
  { id: 'interrupt', name: 'Interrupt', stage: 7, description: 'Cancel a Charging move' },
  { id: 'emit_open', name: 'Emit Open', stage: 8, description: 'Signal Open to allies' },
  { id: 'emit_retreat', name: 'Emit Retreat', stage: 8, description: 'Signal Retreat to allies' },
];

export function sharedActionDef(id: string): SharedActionDef | undefined {
  return SHARED_ACTIONS.find((a) => a.id === id);
}
