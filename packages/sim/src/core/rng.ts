/** State holder for the deterministic random generator (mulberry32). */
export interface RngState {
  rng: number;
}

/** Returns a float in [0, 1) and advances the state. Same seed, same sequence, on every platform. */
export function rngNext(s: RngState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
