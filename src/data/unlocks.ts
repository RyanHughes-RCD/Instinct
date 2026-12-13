// The fixed Unlock track (DESIGN.md "Habit system → Unlock track").
// Conditions/targets carry their own `stage`; this lists the stage sources
// and the shared actions/effects each stage adds.

export type UnlockStage = {
  stage: number;
  name: string;
  unlockedBy: string;
  actions: string[];
  effects: string[];
};

export const UNLOCK_STAGES: UnlockStage[] = [
  { stage: 1, name: 'Basics', unlockedBy: 'Start', actions: ['guard'], effects: ['damage'] },
  { stage: 2, name: 'Healing', unlockedBy: 'Novice boss', actions: ['swap'], effects: ['heal'] },
  { stage: 3, name: 'Threat', unlockedBy: 'Veteran boss', actions: ['taunt'], effects: ['shape_row', 'shape_column'] },
  { stage: 4, name: 'Afflictions', unlockedBy: 'Tamer rank 4', actions: ['cleanse'], effects: ['burned', 'poisoned', 'rooted'] },
  { stage: 5, name: 'Protection', unlockedBy: 'Tamer rank 5', actions: ['shield', 'wait'], effects: ['shield', 'warden_aura'] },
  { stage: 6, name: 'Signals', unlockedBy: 'Tamer rank 6', actions: ['emit_rally', 'emit_charging'], effects: ['signals'] },
  { stage: 7, name: 'Raid mechanics', unlockedBy: 'Heroic boss', actions: ['interrupt'], effects: ['stunned', 'silenced'] },
  { stage: 8, name: 'Mastery', unlockedBy: 'Tamer rank 8–10', actions: ['emit_open', 'emit_retreat'], effects: ['shape_splash', 'shape_all', 'doom_cleanse'] },
];
