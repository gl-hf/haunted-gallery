/**
 * Pure panorama maths for the mountains backdrop (spec scene-backdrops, design "Panorama, pan and features").
 * No three.js here so it is unit- and property-tested in isolation.
 */
import { FALLS, PARALLAX_Y_RATIO, TURN, type MountainLayerSpec } from './layout';
import type { AudioSourceHint } from '../../contracts';

/** v − round(v) ∈ [−0.5, 0.5). */
export function wrapSigned(v: number): number {
  const r = v - Math.round(v);
  return r >= 0.5 ? r - 1 : r;
}

/** Fractional part in [0, 1). */
export function fract(v: number): number {
  const r = v - Math.floor(v);
  return r >= 1 ? 0 : r;
}

/**
 * UV offset (tile units, [0, 1)) of a tiled layer: `fract(k·pan + a·parallax.x)`, where `a` is the parallax amplitude
 * expressed in tiles. Because `k` is a whole number the offset at `pan` and `pan + 1` is identical.
 */
export function layerOffset(pan: number, repeats: number, parallaxX: number, amplitudeTiles: number): number {
  // Wrap the pan first so large pan values keep full precision.
  return fract(repeats * fract(pan) + amplitudeTiles * parallaxX);
}

/** Parallax amplitude of a layer in its own tiles (fraction-of-viewport-width spec × aspect / tile width). */
export function parallaxTiles(l: MountainLayerSpec, aspect: number): number {
  return (l.parallax * aspect) / l.width;
}

/** Vertical parallax shift (screen units) for `parallax.y`. Mouse up moves the land down a little. */
export function parallaxShiftY(l: MountainLayerSpec, aspect: number, parallaxY: number): number {
  return -parallaxY * l.parallax * aspect * PARALLAX_Y_RATIO;
}

/**
 * Screen x of a feature's centre: `wrapSigned(φ − pan)·T` minus its parallax shift. Exactly one copy lies in
 * [−T/2, T/2) for every pan, and `featureX(pan) = featureX(pan + 1)`.
 */
export function featureX(pan: number, phase: number, parallaxX = 0, parallaxUnits = 0): number {
  return wrapSigned(phase - fract(pan) - (parallaxX * parallaxUnits) / TURN) * TURN;
}

const smoothstep01 = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/**
 * Proximity of a feature of width `featureWidth` at screen x `x`: 1 when centred, falling to 0 once it is fully
 * off-screen (`|x| ≥ aspect/2 + w/2`), monotonic in |x|.
 */
export function proximity(x: number, aspect: number, featureWidth: number): number {
  const edge = aspect / 2 + featureWidth / 2;
  return smoothstep01(1 - Math.abs(x) / edge);
}

/** Width of the falling water + plume that the ear should treat as the source (screen units). */
export const WATERFALL_SOURCE_WIDTH = 0.5;

/**
 * Writes the waterfall's stereo pan (screen x / (aspect/2), beyond ±1 off-screen) and proximity into `out`
 * (reused object, no allocation) and returns it.
 */
export function waterfallAudio(
  out: AudioSourceHint,
  pan: number,
  aspect: number,
  phase: number,
  parallaxX = 0,
  parallaxUnits = 0,
): AudioSourceHint {
  const x = featureX(pan, phase, parallaxX, parallaxUnits) + FALLS.x;
  const half = Math.max(1e-6, aspect / 2);
  out.pan = x / half;
  out.proximity = proximity(x, aspect, WATERFALL_SOURCE_WIDTH);
  return out;
}
