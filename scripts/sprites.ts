// Writes public/sprites/<id>.png (and <id>_shiny.png for species) from
// src/data/sprites.ts, plus the app icons in public/icons/.
// Run after changing any sprite: npm run sprites
import { mkdirSync, writeFileSync } from 'node:fs';
import { SPECIES } from '../src/data/species';
import { SPRITES, SPRITE_SIZE } from '../src/data/sprites';
import { renderSprite } from '../src/ui/spriteGen';
import { encodePng, iconPixels } from './png';

const N = SPRITE_SIZE;
mkdirSync('public/sprites', { recursive: true });
mkdirSync('public/icons', { recursive: true });
const species = new Set(SPECIES.map((s) => s.id));
let count = 0;
for (const [id, def] of Object.entries(SPRITES)) {
  writeFileSync(`public/sprites/${id}.png`, encodePng(N, N, renderSprite(def)));
  count++;
  if (species.has(id)) {
    writeFileSync(`public/sprites/${id}_shiny.png`, encodePng(N, N, renderSprite(def, true)));
    count++;
  }
}

// App icons: the Emberwyrm on the app's dark moss background.
const BG: [number, number, number] = [0x1b, 0x21, 0x1c];
const icon = renderSprite(SPRITES.emberwyrm);
for (const [name, size, k] of [['icon-192', 192, 5], ['icon-512', 512, 13], ['maskable-512', 512, 10], ['apple-touch-icon', 180, 5]] as const)
  writeFileSync(`public/icons/${name}.png`, encodePng(size, size, iconPixels(icon, N, k, size, BG)));
console.log(`wrote ${count} sprites and 4 icons`);
