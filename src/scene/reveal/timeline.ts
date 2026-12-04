/**
 * Pure maths for the wireframe reveal. Shared by `useRevealTimeline`, `RevealMaterial` (the GLSL
 * mirrors `revealPhases` exactly, keep them in sync), `Lattice` and `Sparkle`.
 *
 * Normalised reveal time `t` (0..1, default duration 2.6 s):
 *
 * ```
 * t:        0    .1   .2   .3   .4   .5   .6   .7   .8   .9   1
 * sparkle   ^^^^                                                     flash at the very start
 * mask      ======================>                                  top-down sweep 0 → .35
 * wire      /////////////^^^^\\\\\\\\\\\\\\\\\\\\                    rises to .3, gone by .9
 * lattice        ////////////////////=============\\\\\\\\\\          grows .1 → .5, fades .75 → 1
 * glow                          /////^^^\\\\\\\\                     emissive flash .35 → .5 → .8
 * solid                              ///////////////////=====        texture .5 → .85
 * ```
 *
 * All curves are smoothstep based, return values in [0, 1], and settle at t ≥ 1 to
 * `{ mask: 1, wire: 0, glow: 0, solid: 1, lattice: 0 }`.
 */

export interface RevealPhases {
  /** Top-down visibility mask (0 = nothing visible, 1 = whole surface). Monotonic. */
  mask: number;
  /** Wireframe line intensity. Peaks at t ≈ 0.3. */
  wire: number;
  /** Emissive white fill. Peaks at t = 0.5, then decays. */
  glow: number;
  /** Solid textured surface. Monotonic. */
  solid: number;
  /** Lattice / label opacity: grows 0.1–0.5, holds, fades 0.75–1. */
  lattice: number;
}

export const REVEAL_DEFAULT_DURATION = 2.6;

/** GLSL-compatible smoothstep. */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Clamps to [0, 1]; non-finite input counts as finished (1) so content is never left hidden. */
export function clampT(t: number): number {
  if (!Number.isFinite(t)) return t === -Infinity ? 0 : 1;
  return Math.min(1, Math.max(0, t));
}

export function revealPhases(tIn: number): RevealPhases {
  const t = clampT(tIn);
  return {
    mask: smoothstep(0, 0.35, t),
    wire: smoothstep(0, 0.3, t) * (1 - smoothstep(0.55, 0.9, t)),
    glow: smoothstep(0.35, 0.5, t) * (1 - smoothstep(0.5, 0.8, t)),
    solid: smoothstep(0.5, 0.85, t),
    lattice: latticeGrowth(t) * latticeFade(t),
  };
}

/** How far lattice lines have been drawn (0..1, monotonic, 0.1 → 0.5). */
export function latticeGrowth(t: number): number {
  return smoothstep(0.1, 0.5, clampT(t));
}

/** Lattice opacity multiplier (1 → 0 over 0.75 → 1, monotonic decreasing). */
export function latticeFade(t: number): number {
  return 1 - smoothstep(0.75, 1, clampT(t));
}

/** Four-point sparkle intensity: a quick flash over t ∈ [0, 0.14]. */
export function sparkleIntensity(t: number): number {
  const c = clampT(t);
  if (c <= 0 || c >= 0.14) return 0;
  return Math.sin((c / 0.14) * Math.PI);
}

/**
 * Progress for an elapsed time in seconds. `delay` seconds of 0, then linear 0 → 1 over `duration`.
 * Linear on purpose: the phase curves above provide the easing.
 */
export function revealProgressAt(elapsed: number, duration: number = REVEAL_DEFAULT_DURATION, delay = 0): number {
  if (!(duration > 0)) return 1;
  return clampT((elapsed - delay) / duration);
}

/** Frame delta clamp used by every timeline (≤ 1/20 s, never negative). */
export function clampDelta(delta: number): number {
  if (!Number.isFinite(delta) || delta < 0) return 0;
  return Math.min(delta, 1 / 20);
}
