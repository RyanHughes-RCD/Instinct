// Sprites and element colours. Sprite PNGs live in public/sprites/ and are
// generated from the PixelLab art in art/sprites/ by `npm run sprites`.

import { blueprint } from '../data/registry';
import { SPECIES } from '../data/species';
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

const HAS_SHINY = new Set(SPECIES.map((s) => s.id));

export function spriteUrl(speciesId: string, shiny = false): string {
  return `${import.meta.env.BASE_URL}sprites/${speciesId}${shiny && HAS_SHINY.has(speciesId) ? '_shiny' : ''}.png`;
}

/** A dungeon or raid scene (public/scenes/). */
export function sceneUrl(scene: string): string {
  return `${import.meta.env.BASE_URL}scenes/${scene}.png`;
}

/** A gear icon (public/gear/): a Legendary's own, else its slot's; 'rune' for runes. */
export function gearIconUrl(key: string): string {
  return `${import.meta.env.BASE_URL}gear/${key}.png`;
}

export function spriteColor(speciesId: string): string {
  return ELEMENT_COLORS[blueprint(speciesId).element];
}

/** Inline style for a DOM token: the sprite on a tint of its element colour. */
export function tokenStyle(speciesId: string, shiny = false): string {
  return `background-color:${spriteColor(speciesId)}38;background-image:url(${spriteUrl(speciesId, shiny)})`;
}

const images = new Map<string, HTMLImageElement>();

/** A cached sprite image for canvas drawing; `onLoad` runs once it is ready (if it wasn't already). */
export function spriteImage(speciesId: string, onLoad?: () => void, shiny = false): HTMLImageElement {
  const url = spriteUrl(speciesId, shiny);
  let img = images.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    images.set(url, img);
  }
  if (onLoad && !img.complete) img.addEventListener('load', onLoad, { once: true });
  return img;
}
