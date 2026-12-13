import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// CLAUDE rule: src/sim stays pure and deterministic.
describe('src/sim purity', () => {
  const dir = join(__dirname, '..', 'src', 'sim');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
    it(`${f} has no Math.random, Date.now or DOM access`, () => {
      const src = readFileSync(join(dir, f), 'utf8').replace(/\/\/.*$/gm, '');
      expect(src).not.toMatch(/Math\.random|Date\.now|performance\.now|\bdocument\.|\bwindow\.|localStorage/);
    });
  }
});
