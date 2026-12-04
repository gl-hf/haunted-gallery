/**
 * Blinking portraits (requirement 7): seeded interval sequences so portraits never blink in sync.
 */
import { between, seededRandom } from './random';

export const BLINK_MS = 120;
export const BLINK_MIN_INTERVAL_MS = 4000;
export const BLINK_MAX_INTERVAL_MS = 12000;

/** Endless seeded interval generator: each call returns the wait (ms) before the next blink. */
export function createBlinkSequence(seed: string): () => number {
  const rand = seededRandom(`blink:${seed}`);
  return () => Math.round(between(rand, BLINK_MIN_INTERVAL_MS, BLINK_MAX_INTERVAL_MS));
}

/** First `n` intervals (ms) of the blink sequence for `seed`. All lie in [4000, 12000]. */
export function blinkSchedule(seed: string, n = 8): number[] {
  const next = createBlinkSequence(seed);
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(next());
  return out;
}
