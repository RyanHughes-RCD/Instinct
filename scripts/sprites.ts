// Builds public/sprites/ and public/icons/ from the PixelLab originals in
// art/sprites/<id>.png (32×32 RGBA). Species also get <id>_shiny.png, a
// hue-rotated copy. Run after adding or replacing any art: npm run sprites
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BOSSES } from '../src/data/bosses';
import { ENEMIES } from '../src/data/enemies';
import { SPECIES } from '../src/data/species';
import { decodePng, encodePng, hueShift, iconPixels } from './png';

const N = 32;
const SHINY_HUE_SHIFT = 150;
mkdirSync('public/sprites', { recursive: true });
mkdirSync('public/icons', { recursive: true });
const species = new Set(SPECIES.map((s) => s.id));
let count = 0;
for (const { id } of [...SPECIES, ...ENEMIES, ...BOSSES]) {
  const src = `art/sprites/${id}.png`;
  const { w, h, rgba } = decodePng(readFileSync(src));
  if (w !== N || h !== N) throw new Error(`${src} is ${w}×${h}, expected ${N}×${N}`);
  copyFileSync(src, `public/sprites/${id}.png`);
  count++;
  if (species.has(id)) {
    writeFileSync(`public/sprites/${id}_shiny.png`, encodePng(N, N, hueShift(rgba, SHINY_HUE_SHIFT)));
    count++;
  }
}

// App icons: the Emberwyrm on the app's dark moss background.
const BG: [number, number, number] = [0x1b, 0x21, 0x1c];
const icon = new Uint8ClampedArray(decodePng(readFileSync('art/sprites/emberwyrm.png')).rgba);
for (const [name, size, k] of [['icon-192', 192, 5], ['icon-512', 512, 13], ['maskable-512', 512, 10], ['apple-touch-icon', 180, 5]] as const)
  writeFileSync(`public/icons/${name}.png`, encodePng(size, size, iconPixels(icon, N, k, size, BG)));
console.log(`wrote ${count} sprites and 4 icons`);
