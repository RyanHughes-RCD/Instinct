// Account-wide unlock state: the Unlock track stage, party size and grid
// width (derived from tamer rank and boss clears in progression.ts), plus
// single pieces unlocked early by the Unlock Shop or Wild Habit extraction.

import { sharedActionDef } from '../data/actions';
import { CONDITIONS } from '../data/conditions';
import { moveDef } from '../data/moves';
import { TARGETS } from '../data/targets';
import type { ActionId, ConditionId, SignalId, TargetId } from '../data/types';
import { UNLOCK_STAGES } from '../data/unlocks';

export type UnlockState = {
  stage: number;
  partySize: number;
  gridCols: 3 | 4;
  /** Condition, target and action ids unlocked outside the track. */
  extra?: string[];
  /** Unlock Shop: percent params in steps of 5. */
  fineParams?: boolean;
};

export const DEFAULT_UNLOCKS: UnlockState = { stage: 7, partySize: 3, gridCols: 3 };
export const MAX_STAGE = UNLOCK_STAGES.length;

export const SIGNAL_STAGE: Record<SignalId, number> = { rally: 6, charging: 6, open: 8, retreat: 8 };

export function conditionStage(id: ConditionId): number {
  return CONDITIONS.find((c) => c.id === id)?.stage ?? 99;
}
export function targetStage(id: TargetId): number {
  return TARGETS.find((t) => t.id === id)?.stage ?? 99;
}
export function actionStage(id: ActionId): number {
  return sharedActionDef(id)?.stage ?? moveDef(id)?.stage ?? 99;
}

export function stageName(stage: number): string {
  const s = UNLOCK_STAGES.find((x) => x.stage === stage);
  return s ? `stage ${s.stage}: ${s.name} (${s.unlockedBy})` : `stage ${stage}`;
}

/** Why a piece is locked, or null if it is usable. `id` lets single early unlocks through. */
export function lockReason(stage: number, u: UnlockState, id?: string): string | null {
  if (stage <= u.stage) return null;
  if (id && u.extra?.includes(id)) return null;
  return `Unlocks at ${stageName(stage)}`;
}

export function isUnlocked(id: string, stage: number, u: UnlockState): boolean {
  return lockReason(stage, u, id) === null;
}
