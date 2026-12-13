// Turns a sprite's pixel map (src/data/sprites.ts) into 32×32 RGBA pixels:
// place it on a 16×16 canvas, double it with EPX edge smoothing, shade the
// top and bottom edges, then draw a coloured outline. Pure (no DOM), so the
// sprite script and the tests can run it in Node.

import { FIXED_COLORS, SHINY_HUE_SHIFT, SPRITE_MAX, SPRITE_SIZE, type SpriteDef } from '../data/sprites';

type RGB = [number, number, number];
const HALF = SPRITE_SIZE / 2;

/** The pixel map placed on a 16×16 grid: centred, on the bottom edge (or centred vertically if it floats). */
export function placeSprite(def: SpriteDef): string[][] {
  const h = def.rows.length;
  const w = Math.max(...def.rows.map((r) => r.length));
  if (h > SPRITE_MAX || w > SPRITE_MAX) throw new Error(`sprite is ${w}×${h}, max ${SPRITE_MAX}`);
  const grid = Array.from({ length: HALF }, () => Array<string>(HALF).fill('.'));
  const x0 = Math.floor((HALF - w) / 2);
  const y0 = def.float ? Math.floor((HALF - h) / 2) : HALF - 1 - h;
  def.rows.forEach((row, y) => [...row].forEach((ch, x) => { grid[y0 + y][x0 + x] = ch; }));
  return grid;
}

/** EPX / Scale2x: doubles a grid, rounding diagonal edges. */
export function epx(g: string[][]): string[][] {
  const h = g.length;
  const w = g[0].length;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? '.' : g[y][x]);
  const out = Array.from({ length: h * 2 }, () => Array<string>(w * 2).fill('.'));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = g[y][x];
      const a = at(x, y - 1), b = at(x + 1, y), c = at(x - 1, y), d = at(x, y + 1);
      let p1 = p, p2 = p, p3 = p, p4 = p;
      if (c === a && c !== d && a !== b) p1 = a;
      if (a === b && a !== c && b !== d) p2 = b;
      if (d === c && d !== b && c !== a) p3 = c;
      if (b === d && b !== a && d !== c) p4 = d;
      out[y * 2][x * 2] = p1;
      out[y * 2][x * 2 + 1] = p2;
      out[y * 2 + 1][x * 2] = p3;
      out[y * 2 + 1][x * 2 + 1] = p4;
    }
  return out;
}

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const mix = (c: RGB, t: RGB, k: number): RGB => [0, 1, 2].map((i) => Math.round(c[i] + (t[i] - c[i]) * k)) as RGB;
const lighten = (c: RGB, k: number) => mix(c, [255, 255, 255], k);
const darken = (c: RGB, k: number) => mix(c, [0, 0, 0], k);

/** Rotates a colour's hue by `deg`, keeping lightness and saturation. */
export function hueShift([r, g, b]: RGB, deg: number): RGB {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [r, g, b];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hh = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  hh = (((hh * 60 + deg) % 360) + 360) % 360 / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    t = ((t % 1) + 1) % 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [Math.round(f(hh + 1 / 3) * 255), Math.round(f(hh) * 255), Math.round(f(hh - 1 / 3) * 255)];
}

/** 32×32 RGBA pixels for a sprite. */
export function renderSprite(def: SpriteDef, shiny = false): Uint8ClampedArray {
  const g = epx(placeSprite(def));
  const n = SPRITE_SIZE;
  const color = (ch: string): RGB => {
    if (FIXED_COLORS[ch]) return hexToRgb(FIXED_COLORS[ch]);
    const hex = def.palette[ch];
    if (!hex) throw new Error(`sprite uses "${ch}", which is not in its palette`);
    const c = hexToRgb(hex);
    return shiny ? hueShift(c, SHINY_HUE_SHIFT) : c;
  };
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && g[y][x] !== '.';
  const px = new Uint8ClampedArray(n * n * 4);
  const put = (x: number, y: number, c: RGB) => {
    const i = (y * n + x) * 4;
    px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const ch = g[y][x];
      if (ch !== '.') {
        let c = color(ch);
        if (!FIXED_COLORS[ch]) {
          // Light from above: a lit top edge, a shaded underside and right side.
          if (!filled(x, y - 1) || !filled(x - 1, y - 1)) c = lighten(c, 0.22);
          else if (!filled(x, y + 1) || !filled(x + 1, y)) c = darken(c, 0.25);
          else if (!filled(x, y + 2)) c = darken(c, 0.12);
        }
        put(x, y, c);
        continue;
      }
      // Outline: a dark version of the neighbouring colour.
      const nb = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => (filled(x + dx, y + dy) ? g[y + dy][x + dx] : null)).find((v) => v);
      if (nb) put(x, y, darken(color(nb === 'e' ? 'k' : nb), 0.68));
    }
  return px;
}
