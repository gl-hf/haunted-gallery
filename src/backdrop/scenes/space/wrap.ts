/** Wrapping and small numeric helpers for the panorama (pure, allocation-free). */

/** x wrapped into [0, 1). */
export function wrap01(x: number): number {
  const r = x - Math.floor(x);
  // x - floor(x) rounds to exactly 1 for tiny negative x (e.g. -1e-20)
  return r >= 1 ? 0 : r;
}

/** x wrapped into [-0.5, 0.5): the signed shortest distance in turns. */
export function wrapCentered(x: number): number {
  return wrap01(x + 0.5) - 0.5;
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Screen x (view-height units, 0 = centre) of an object that lives at panorama position `u` (turns) on a layer that
 * is `width` units per repeat, for the current `pan`/`drift` (turns of that repeat) and an already scaled parallax
 * offset (view-height units; content moves opposite the pointer).
 */
export function layerX(u: number, pan: number, drift: number, width: number, parallaxOffset: number): number {
  return wrapCentered(u - pan - drift) * width - parallaxOffset;
}

/** Deterministic PRNG (mulberry32): returns a function yielding floats in [0, 1). */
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
