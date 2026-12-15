// Seeded PRNG for the simulator. The generator state is a single 32-bit
// integer kept inside BattleState, so snapshots capture it exactly.
// Never use Math.random() in src/sim.

export type RngState = { rng: number };

/** mulberry32: returns a float in [0, 1) and advances the state. */
export function nextFloat(s: RngState): number {
  s.rng = (s.rng + 0x6d2b79f5) | 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Float in [min, max). */
export function nextRange(s: RngState, min: number, max: number): number {
  return min + (max - min) * nextFloat(s);
}

/** Integer in [0, n). */
export function nextInt(s: RngState, n: number): number {
  return Math.min(n - 1, Math.floor(nextFloat(s) * n));
}

/** True with probability p. */
export function chance(s: RngState, p: number): boolean {
  return nextFloat(s) < p;
}

/** Deterministic 32-bit mix of a seed and an index, e.g. hash(runSeed, encounterIndex). */
export function hash(seed: number, n: number): number {
  let h = (seed ^ 0x9e3779b9) | 0;
  h = Math.imul(h ^ (n + 0x7f4a7c15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** FNV-1a 32-bit hash of a string, as 8 hex chars. */
export function hashString(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
