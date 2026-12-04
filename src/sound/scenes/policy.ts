/**
 * Pure policy for the scene soundscapes (no Tone.js here; unit + property tested).
 *
 * - `nextOneShotDelay`: gap between two random one-shots (eagle, bleat, radio static...).
 * - `chooseOneShot`: weighted pick of the next one-shot.
 * - `sourceTargets`: maps the backdrop's `AudioSourceHint` (pan, proximity) to gain / filter / pan targets of the
 *   positional source (waterfall, sheep flock, planet).
 */
import type { AudioSourceHint } from '@/backdrop/contracts';

/** Scene switch crossfade; also the day ↔ night crossfade (matches the backdrop's `frame.night` easing). */
export const SCENE_CROSSFADE_S = 2.5;
/** Old scene is disposed this long after its fade-out ended. */
export const SCENE_DISPOSE_MARGIN_S = 0.3;

export const ONE_SHOT_MIN_MS = 8000;
export const ONE_SHOT_MAX_MS = 30000;

/** Ramp used for every source update (the host sends ~10 updates/s, so ramps overlap smoothly). */
export const SOURCE_RAMP_S = 0.15;
/** Source updates smaller than this (pan and proximity) are skipped: no automation events for jitter. */
export const SOURCE_EPSILON = 0.004;

/** Delay until the next one-shot, uniformly in [8 s, 30 s]. `rand` is expected in [0, 1); anything else is clamped. */
export function nextOneShotDelay(rand: () => number): number {
  const r = rand();
  const u = Number.isFinite(r) ? Math.min(1, Math.max(0, r)) : 0.5;
  return Math.round(ONE_SHOT_MIN_MS + u * (ONE_SHOT_MAX_MS - ONE_SHOT_MIN_MS));
}

export type OneShotWeights<K extends string> = Readonly<Record<K, number>>;

/**
 * Weighted choice. `r` in [0, 1) selects proportionally to the (non-negative, finite) weights.
 * Returns null when no weight is positive.
 */
export function chooseOneShot<K extends string>(weights: OneShotWeights<K>, r: number): K | null {
  const keys = Object.keys(weights) as K[];
  let total = 0;
  for (const k of keys) total += weightOf(weights[k]);
  if (total <= 0) return null;
  const u = Number.isFinite(r) ? Math.min(1 - 1e-9, Math.max(0, r)) : 0;
  let x = u * total;
  let last: K | null = null;
  for (const k of keys) {
    const w = weightOf(weights[k]);
    if (w <= 0) continue;
    last = k;
    x -= w;
    if (x < 0) return k;
  }
  return last; // float rounding at the top end
}

function weightOf(w: number): number {
  return Number.isFinite(w) && w > 0 ? w : 0;
}

export interface SourceCurve {
  /** low-pass cutoff at proximity 0 (Hz) */
  baseCutoff: number;
  /** added to the cutoff at proximity 1 (Hz) */
  spanCutoff: number;
  /** gain factor at proximity 0 (1 at proximity 1) */
  minGain: number;
}

export interface SourceTargets {
  /** −1..1 (clamped) */
  pan: number;
  /** 0..1 (clamped) */
  proximity: number;
  /** 0..1 gain factor (multiplied by the source's max gain) */
  gain: number;
  /** main low-pass cutoff (Hz) */
  cutoff: number;
  /** extra "behind the edge of the screen" low-pass (Hz): fully open on-screen, closes beyond |pan| > 1 */
  offCutoff: number;
}

/** Waterfall curve from the brief: cutoff = 600 Hz + proximity · 6 kHz, gain = 0.15 + 0.85 · proximity. */
export const WATERFALL_CURVE: SourceCurve = { baseCutoff: 600, spanCutoff: 6000, minGain: 0.15 };

export const OFF_CUTOFF_OPEN = 16000;
export const OFF_CUTOFF_CLOSED = 700;

/**
 * Targets for a positional source. `null` (no hint: backdrop hidden or scene without a source) = far away, centred.
 * Off-screen (|pan| > 1) the source stays panned to that edge and an extra low-pass closes exponentially, reaching
 * `OFF_CUTOFF_CLOSED` one screen width beyond the edge.
 */
export function sourceTargets(
  hint: AudioSourceHint | null,
  curve: SourceCurve,
  /** Optional object to write into (allocation-free path for the ~10 Hz updates). */
  out: SourceTargets = { pan: 0, proximity: 0, gain: 0, cutoff: 0, offCutoff: 0 },
): SourceTargets {
  const rawPan = hint && Number.isFinite(hint.pan) ? hint.pan : 0;
  const rawProx = hint && Number.isFinite(hint.proximity) ? hint.proximity : 0;
  const proximity = Math.min(1, Math.max(0, rawProx));
  const excess = Math.min(1, Math.max(0, Math.abs(rawPan) - 1));
  out.pan = Math.min(1, Math.max(-1, rawPan));
  out.proximity = proximity;
  out.gain = curve.minGain + (1 - curve.minGain) * proximity;
  out.cutoff = curve.baseCutoff + curve.spanCutoff * proximity;
  out.offCutoff = OFF_CUTOFF_OPEN * (OFF_CUTOFF_CLOSED / OFF_CUTOFF_OPEN) ** excess;
  return out;
}
