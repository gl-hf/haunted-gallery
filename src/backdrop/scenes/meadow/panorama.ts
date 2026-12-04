/** Pure panorama maths for the meadow scene (no three.js). */
import { TURN } from './config';

/** v − round(v), in [−0.5, 0.5) */
export function wrapSigned(v: number): number {
  const r = v - Math.round(v);
  return r >= 0.5 ? r - 1 : r;
}

/** How far a layer is scrolled, in scene units: all layers share the pan speed, depth shows through parallax. */
export function layerShift(pan: number, parallaxX: number, parallaxFrac: number, aspect: number): number {
  return pan * TURN + parallaxX * parallaxFrac * aspect;
}

/** Screen x of a once-per-turn feature at `phase` (turns) for a layer scrolled by `shift` units. */
export function featureScreenX(phase: number, shift: number): number {
  return wrapSigned(phase - shift / TURN) * TURN;
}

/**
 * Stereo pan and proximity of a sound source at screen x `x` (scene units) of half-width `halfWidth`:
 * pan = x / (aspect/2) (beyond ±1 off-screen), proximity falls off smoothly towards and past the edges.
 */
export function audioHint(x: number, aspect: number, halfWidth: number, out: { pan: number; proximity: number }) {
  const half = aspect / 2;
  out.pan = x / half;
  const t = Math.min(1, Math.max(0, 1 - Math.abs(x) / (half + halfWidth)));
  out.proximity = t * t * (3 - 2 * t);
  return out;
}
