// Placeholder art: colored shapes with a letter (DESIGN.md allows this for early milestones).

import { blueprint } from '../data/registry';
import type { ElementId, RoleId } from '../data/types';

export const ELEMENT_COLORS: Record<ElementId, string> = {
  ember: '#e0703a',
  moss: '#6fae4f',
  tide: '#3f8fd0',
  stone: '#9a8f7c',
  bone: '#d8d2bc',
  radiant: '#e8c950',
  neutral: '#8b8f99',
};

export const ROLE_ICONS: Record<RoleId, string> = { tank: '🛡', damage: '⚔', support: '✚', boss: '★' };

export function spriteLetter(speciesId: string): string {
  const n = blueprint(speciesId).name;
  return n[0].toUpperCase();
}

export function spriteColor(speciesId: string): string {
  return ELEMENT_COLORS[blueprint(speciesId).element];
}

/** Small DOM token used in the grid editor and Den strip. */
export function tokenStyle(speciesId: string): string {
  return `background:${spriteColor(speciesId)}`;
}
