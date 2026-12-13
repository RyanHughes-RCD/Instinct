import { BOSSES } from './bosses';
import { ENEMIES } from './enemies';
import { SPECIES } from './species';
import type { SpeciesDef } from './types';

const INDEX = new Map<string, SpeciesDef>([...SPECIES, ...BOSSES, ...ENEMIES].map((s) => [s.id, s]));

/** Look up any creature blueprint (species or boss) by id. */
export function blueprint(id: string): SpeciesDef {
  const s = INDEX.get(id);
  if (!s) throw new Error(`Unknown species or boss: ${id}`);
  return s;
}
