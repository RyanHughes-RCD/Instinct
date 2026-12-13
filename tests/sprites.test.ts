import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodePng, encodePng, hueShift } from '../scripts/png';
import { BOSSES } from '../src/data/bosses';
import { ENEMIES } from '../src/data/enemies';
import { SPECIES } from '../src/data/species';

const ids = [...SPECIES, ...ENEMIES, ...BOSSES].map((s) => s.id);

describe('sprites', () => {
  it('every species, enemy and boss has PixelLab art and a built PNG', () => {
    for (const id of ids) {
      expect(existsSync(`art/sprites/${id}.png`), `art/sprites/${id}.png`).toBe(true);
      expect(existsSync(`public/sprites/${id}.png`), `${id}.png (run npm run sprites)`).toBe(true);
    }
    for (const s of SPECIES) expect(existsSync(`public/sprites/${s.id}_shiny.png`), `${s.id}_shiny.png`).toBe(true);
  });

  it('art is 32×32 with a transparent background and visible pixels', () => {
    for (const id of ids) {
      const { w, h, rgba } = decodePng(readFileSync(`art/sprites/${id}.png`));
      expect([w, h], id).toEqual([32, 32]);
      expect(rgba[3], `${id} corner`).toBe(0);
      expect(rgba.filter((v, i) => i % 4 === 3 && v > 0).length, id).toBeGreaterThan(40);
    }
  });

  it('decodePng round-trips encodePng, and hueShift changes colour but not alpha', () => {
    const { rgba } = decodePng(readFileSync('art/sprites/cragling.png'));
    expect(decodePng(encodePng(32, 32, rgba)).rgba).toEqual(rgba);
    const shiny = hueShift(rgba, 150);
    expect(Buffer.from(shiny).equals(Buffer.from(rgba))).toBe(false);
    for (let i = 3; i < rgba.length; i += 4) expect(shiny[i]).toBe(rgba[i]);
  });
});
