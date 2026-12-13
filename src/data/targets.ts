import type { TargetId } from './types';

export type TargetDef = {
  id: TargetId;
  label: string;
  kind: 'ally' | 'enemy';
  group: boolean;
  stage: number;
};

export const TARGETS: TargetDef[] = [
  { id: 'self', label: 'Itself', kind: 'ally', group: false, stage: 1 },
  { id: 'nearest_enemy', label: 'Nearest enemy', kind: 'enemy', group: false, stage: 1 },
  { id: 'lowest_hp_ally', label: 'Lowest-HP ally', kind: 'ally', group: false, stage: 2 },
  { id: 'lowest_hp_enemy', label: 'Lowest-HP enemy', kind: 'enemy', group: false, stage: 2 },
  { id: 'enemy_frontline', label: 'Enemy frontline', kind: 'enemy', group: true, stage: 3 },
  { id: 'last_attacker', label: 'Last attacker', kind: 'enemy', group: false, stage: 3 },
  { id: 'ally_with_status', label: 'Ally with status', kind: 'ally', group: false, stage: 4 },
  { id: 'highest_threat_enemy', label: 'Highest-threat enemy', kind: 'enemy', group: false, stage: 4 },
  { id: 'adjacent_allies', label: 'Adjacent allies', kind: 'ally', group: true, stage: 5 },
  { id: 'enemy_backline', label: 'Enemy backline', kind: 'enemy', group: true, stage: 5 },
  { id: 'signal_sender', label: 'Signal sender', kind: 'ally', group: false, stage: 6 },
  { id: 'charging_enemy', label: 'Charging enemy', kind: 'enemy', group: false, stage: 7 },
  { id: 'boss', label: 'The boss', kind: 'enemy', group: false, stage: 7 },
  { id: 'all_allies', label: 'All allies', kind: 'ally', group: true, stage: 8 },
];

export function targetDef(id: TargetId): TargetDef {
  const t = TARGETS.find((d) => d.id === id);
  if (!t) throw new Error(`Unknown target ${id}`);
  return t;
}
