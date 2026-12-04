/**
 * Small deterministic randomness helpers shared by the haunted effects.
 * Seeded so tests are reproducible and portraits / ghosts don't act in sync.
 */

/** 32-bit FNV-1a hash of a string. */
export function hashString(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 PRNG: returns a function producing floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded RNG from a string seed. */
export function seededRandom(seed: string): () => number {
  return mulberry32(hashString(seed));
}

/** Uniform value in [min, max] from a rand() in [0, 1). */
export function between(rand: () => number, min: number, max: number): number {
  const r = Math.min(Math.max(rand(), 0), 1);
  return min + (max - min) * r;
}
