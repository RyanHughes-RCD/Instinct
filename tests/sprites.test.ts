import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOSSES } from '../src/data/bosses';
import { ENEMIES } from '../src/data/enemies';
import { SPECIES } from '../src/data/species';
import { FIXED_COLORS, SPRITES, SPRITE_MAX, SPRITE_SIZE } from '../src/data/sprites';
import { renderSprite } from '../src/ui/spriteGen';

const ids = [...SPECIES, ...ENEMIES, ...BOSSES].map((s) => s.id);

describe('sprites', () => {
  it('every species, enemy and boss has a sprite and a PNG', () => {
    for (const id of ids) {
      expect(SPRITES[id], id).toBeDefined();
      expect(existsSync(`public/sprites/${id}.png`), `${id}.png (run npm run sprites)`).toBe(true);
    }
    for (const s of SPECIES) expect(existsSync(`public/sprites/${s.id}_shiny.png`), `${s.id}_shiny.png`).toBe(true);
  });

  it('pixel maps fit and only use their palette', () => {
    for (const [id, def] of Object.entries(SPRITES)) {
      expect(def.rows.length, id).toBeLessThanOrEqual(SPRITE_MAX);
      for (const row of def.rows) {
        expect(row.length, id).toBeLessThanOrEqual(SPRITE_MAX);
        for (const ch of row) expect(ch === '.' || ch in FIXED_COLORS || ch in def.palette, `${id}: "${ch}"`).toBe(true);
      }
    }
  });

  it('renders 32×32 with an outline, and shiny differs', () => {
    for (const [id, def] of Object.entries(SPRITES)) {
      const px = renderSprite(def);
      expect(px.length).toBe(SPRITE_SIZE * SPRITE_SIZE * 4);
      // Edges stay transparent: there is room for the outline.
      for (let i = 0; i < SPRITE_SIZE; i++) expect(px[i * 4 + 3], `${id} top row`).toBe(0);
      expect(px.some((v, i) => i % 4 === 3 && v === 255), id).toBe(true);
      if (SPECIES.some((s) => s.id === id)) expect(Buffer.from(renderSprite(def, true)).equals(Buffer.from(px)), id).toBe(false);
    }
  });

  it('PNGs are 32×32', () => {
    const png = readFileSync('public/sprites/cragling.png');
    expect(png.readUInt32BE(16)).toBe(SPRITE_SIZE);
    expect(png.readUInt32BE(20)).toBe(SPRITE_SIZE);
  });
});
