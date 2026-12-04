/** Deterministic per-instance data for the near star Points and the night ghosts (pure). */
import { mulberry32 } from './wrap';

export interface NearStars {
  /** xyz per star: u (tile coordinate, 0..1), y (view-height units), 0 */
  positions: Float32Array;
  /** per star: size (view-height units), twinkle phase (0..1), tint (0 warm … 1 cool), sparkle (0..1) */
  data: Float32Array;
}

export function createNearStars(count: number, seed: number): NearStars {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand();
    positions[i * 3 + 1] = -0.52 + 1.04 * rand();
    positions[i * 3 + 2] = 0;
    const big = rand() ** 5; // mostly small, a few big sparkles
    data[i * 4] = 0.006 + 0.04 * big;
    data[i * 4 + 1] = rand();
    data[i * 4 + 2] = rand();
    data[i * 4 + 3] = big > 0.25 ? 1 : big * 3;
  }
  return { positions, data };
}

/** per ghost: u (turns), y (view-height units), size (view-height units), phase (0..1) */
export const GHOST_DATA: readonly number[] = [
  -0.062, 0.28, 0.068, 0.13, //
  0.021, 0.04, 0.05, 0.61, //
  0.43, 0.22, 0.062, 0.87,
];
export const GHOST_INSTANCES = GHOST_DATA.length / 4;
