import type { ElementId } from './types';

/** Ember beats Moss, Moss beats Tide, Tide beats Ember. */
export const ELEMENT_BEATS: Partial<Record<ElementId, ElementId>> = {
  ember: 'moss',
  moss: 'tide',
  tide: 'ember',
};

export const TYPE_MULT = {
  superEffective: 1.5,
  resisted: 0.67,
  stoneVsPhysical: 0.75,
  boneVsElemental: 0.75,
  boneVsRadiant: 1.5,
};

/** Damage taken multiplier by row (0 = Front). */
export const ROW_MULT = [1.0, 0.9, 0.75];
/** Area moves deal this fraction to each target. */
export const AREA_MULT = 0.6;
export const VARIANCE: [number, number] = [0.9, 1.1];
/** Heals use power × MAG / HEAL_DIVISOR. */
export const HEAL_DIVISOR = 10;
/** Stats grow this much per level above 1 (linear, rounded down). */
export const GROWTH_PER_LEVEL = 0.06;
export const CHARGE_TO_ACT = 100;
export const WAIT_KEEPS = 50;
export const MAX_TICKS = 300;
