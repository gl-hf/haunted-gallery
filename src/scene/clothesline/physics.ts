/**
 * Pure physics for the clothesline (`.kiro/specs/immersive-scene` §7, design "Clothesline math").
 * No three.js, no allocation in the step functions: every `step*` mutates and returns its state
 * object so the scene can call them from `useFrame`.
 *
 * Conventions: world units, y up. The rope is a catenary between two anchors at y = 0 that are
 * `span` apart; `catenaryY(0) = catenaryY(span) = 0` and the lowest point `-sag` is at `span / 2`.
 */

/** Largest frame delta the integrators accept (s). Longer frames (hidden tab, jank) are clamped. */
export const MAX_DT = 1 / 20;
/** Fixed sub-step of the print springs (s). */
export const SPRING_SUBSTEP = 1 / 120;
/** Hard bound of a print's swing angle (12°). */
export const MAX_SWING = (12 * Math.PI) / 180;

/** Frame delta clamp shared by every integrator: never negative/NaN, at most `MAX_DT`. */
export function clampDt(dt: number): number {
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(dt, MAX_DT);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

// ---------------------------------------------------------------------------------------------
// Catenary
// ---------------------------------------------------------------------------------------------

/**
 * Catenary parameter `a` for a rope of horizontal `span` that sags `sag` at the centre:
 * solves `sag = a·(cosh(span / 2a) − 1)` by bisection on `u = span / 2a`.
 * Returns `Infinity` for a straight rope (`sag <= 0`).
 */
export function catenaryParam(span: number, sag: number): number {
  if (!(span > 0) || !(sag > 0)) return Infinity;
  const ratio = sag / span;
  // g(u) = (cosh u − 1) / 2u = sinh²(u/2) / u is strictly increasing on u > 0, g(0+) = 0.
  const g = (u: number) => {
    const s = Math.sinh(u / 2);
    return (s * s) / u;
  };
  let hi = 1;
  while (g(hi) < ratio && hi < 1400) hi *= 2;
  let lo = 0;
  for (let i = 0; i < 200 && hi - lo > hi * 1e-15; i++) {
    const mid = (lo + hi) / 2;
    if (g(mid) < ratio) lo = mid;
    else hi = mid;
  }
  const u = (lo + hi) / 2;
  return u > 0 ? span / (2 * u) : Infinity;
}

/**
 * Height of the catenary with parameter `a` (from `catenaryParam`) at `x` measured from the left
 * anchor. Written as a product of sinh terms (`−a(cosh u − cosh v) = −2a·sinh((u+v)/2)·sinh((u−v)/2)`),
 * which is exactly 0 at both anchors, exactly symmetric and free of cancellation for tiny sags.
 * Valid beyond the anchors too (the rope keeps rising).
 */
export function catenaryYWithParam(x: number, span: number, a: number): number {
  if (!Number.isFinite(a) || !(a > 0) || !(span > 0)) return 0;
  const u = span / (2 * a);
  const v = (x - span / 2) / a;
  return -2 * a * Math.sinh((u + v) / 2) * Math.sinh((u - v) / 2);
}

/** Catenary through (0, 0) and (span, 0) whose lowest point is (span / 2, −sag). */
export function catenaryY(x: number, span: number, sag: number): number {
  return catenaryYWithParam(x, span, catenaryParam(span, sag));
}

/**
 * Fills `out` with `segments + 1` rope vertices (xyz) centred on x = 0: anchors at ±span/2, the
 * rope extended by `extend` beyond each anchor, y from the catenary (parameter `a`) and z bowed
 * back by `−arc·x²` (the line curves gently away at the screen edges). Returns the vertex count.
 */
export function ropePoints(out: Float32Array, segments: number, span: number, a: number, extend: number, arc = 0): number {
  const count = Math.min(Math.floor(out.length / 3), segments + 1);
  if (count < 2) return 0;
  const from = -span / 2 - extend;
  const step = (span + 2 * extend) / (count - 1);
  for (let i = 0; i < count; i++) {
    const x = from + i * step;
    out[i * 3] = x;
    out[i * 3 + 1] = catenaryYWithParam(x + span / 2, span, a);
    out[i * 3 + 2] = -arc * x * x;
  }
  return count;
}

// ---------------------------------------------------------------------------------------------
// Print spring (pendulum around the clip)
// ---------------------------------------------------------------------------------------------

export interface SpringState {
  /** Swing angle (rad, counter-clockwise positive = bottom swings right). */
  angle: number;
  /** Angular velocity (rad/s). */
  velocity: number;
}

export interface SpringInput {
  /** Angular acceleration from outside (line motion, wind), rad/s². */
  force: number;
}

export interface SpringParams {
  stiffness: number;
  damping: number;
  /** |angle| bound, default `MAX_SWING`. */
  limit?: number;
}

/** A print: ~1 Hz swing, damping ratio ≈ 0.28 (a few visible swings, settles in ~4 s). */
export const PRINT_SPRING: Readonly<SpringParams> = { stiffness: 40, damping: 3.6, limit: MAX_SWING };
/** The rope's extra sag (world units): stiffer, small, quickly damped bounce. */
export const ROPE_SPRING: Readonly<SpringParams> = { stiffness: 90, damping: 5.5, limit: 0.05 };

/**
 * Damped spring `θ'' = −k·θ − c·θ' + f`, semi-implicit Euler in fixed `SPRING_SUBSTEP` sub-steps over
 * `clampDt(dt)`. The angle is clamped to ±limit (velocity into the bound is removed), so it can never
 * blow up. Mutates and returns `state`.
 */
export function stepSpring(state: SpringState, input: SpringInput, params: SpringParams, dt: number): SpringState {
  const k = params.stiffness;
  const c = params.damping;
  const limit = params.limit ?? MAX_SWING;
  const f = Number.isFinite(input.force) ? input.force : 0;
  let angle = Number.isFinite(state.angle) ? clamp(state.angle, -limit, limit) : 0;
  let vel = Number.isFinite(state.velocity) ? state.velocity : 0;
  let remaining = clampDt(dt);
  while (remaining > 1e-9) {
    const h = remaining < SPRING_SUBSTEP ? remaining : SPRING_SUBSTEP;
    vel += (-k * angle - c * vel + f) * h;
    angle += vel * h;
    if (angle > limit) {
      angle = limit;
      if (vel > 0) vel = 0;
    } else if (angle < -limit) {
      angle = -limit;
      if (vel < 0) vel = 0;
    }
    remaining -= h;
  }
  // Flush sub-perceptual motion to exact rest so "settled" checks can succeed.
  if (f === 0 && Math.abs(angle) < 1e-6 && Math.abs(vel) < 1e-5) {
    angle = 0;
    vel = 0;
  }
  state.angle = angle;
  state.velocity = vel;
  return state;
}

/** true when a spring is visually at rest. */
export function springSettled(state: SpringState, eps = 2e-4): boolean {
  return Math.abs(state.angle) < eps && Math.abs(state.velocity) < eps * 10;
}

/** Largest |force| `swingForce` returns (rad/s²). */
export const MAX_SWING_FORCE = 12;
/** Gain of the line's velocity (air drag on the print). */
const VELOCITY_GAIN = 1.0;
/** Gain of the line's acceleration (pendulum in an accelerating frame). */
const ACCEL_GAIN = 0.14;
/** Wind gain at SWAY = 1. */
const WIND_GAIN = 2.4;

/** Smooth, slow pseudo-noise in [−1, 1] (three incommensurate sines; `seed` shifts the phase). */
export function windNoise(t: number, seed: number): number {
  return (
    0.5 * Math.sin(t * 0.73 + seed * 1.7) +
    0.3 * Math.sin(t * 1.31 + seed * 2.9 + 1.1) +
    0.2 * Math.sin(t * 0.29 + seed * 0.7 + 2.3)
  );
}

export interface SwingDrive {
  /** Velocity of the prints across the screen (world units/s, + = rightwards). */
  velocity: number;
  /** Acceleration of the prints across the screen (world units/s²). */
  acceleration: number;
  /** SWAY slider 0..1 (0 = still). */
  sway: number;
  /** Seconds (wind clock). */
  time: number;
  /** Per-print phase seed. */
  seed: number;
}

/**
 * Angular forcing of one print. Moving the line rightwards trails the print's bottom to the left
 * (negative angle), accelerating it kicks the bottom the other way; SWAY scales both and adds wind.
 * Default SWAY 0.5 → gain 1. Always within ±MAX_SWING_FORCE.
 */
export function swingForce(d: SwingDrive): number {
  const sway = Number.isFinite(d.sway) ? clamp(d.sway, 0, 1) : 0;
  if (sway === 0) return 0;
  const v = Number.isFinite(d.velocity) ? d.velocity : 0;
  const a = Number.isFinite(d.acceleration) ? d.acceleration : 0;
  const line = -(VELOCITY_GAIN * v + ACCEL_GAIN * a) * sway * 2;
  const wind = WIND_GAIN * sway * windNoise(Number.isFinite(d.time) ? d.time : 0, d.seed);
  return clamp(line + wind, -MAX_SWING_FORCE, MAX_SWING_FORCE);
}

// ---------------------------------------------------------------------------------------------
// Line scrolling: inertia, soft edges, snapping
// ---------------------------------------------------------------------------------------------

export interface InertiaState {
  /** Camera x along the line (world units). */
  scroll: number;
  /** Scroll velocity (world units/s). */
  velocity: number;
}

export interface InertiaParams {
  /** Exponential velocity decay rate (1/s). */
  friction: number;
  min: number;
  max: number;
  /** How far past min/max the line may travel (soft edge). */
  overscroll: number;
  /** Extra decay rate while past an edge (1/s). Default 14. */
  edgeFriction?: number;
  /** Rate at which the position relaxes back to the edge (1/s). Default 9. */
  edgeReturn?: number;
}

/**
 * One inertia step: `v *= exp(−μ·dt)`, `x += v·dt`; past an edge the velocity decays faster and the
 * position relaxes back toward the edge; finally x is hard-clamped to [min − overscroll, max + overscroll]
 * (velocity zeroed if clamped). |v| never increases. Mutates and returns `state`.
 */
export function stepInertia(state: InertiaState, dt: number, params: InertiaParams): InertiaState {
  const h = clampDt(dt);
  const { min, max } = params;
  const over = Math.max(0, params.overscroll);
  let x = Number.isFinite(state.scroll) ? state.scroll : min;
  let v = Number.isFinite(state.velocity) ? state.velocity : 0;
  v *= Math.exp(-Math.max(0, params.friction) * h);
  x += v * h;
  if (x < min || x > max) {
    const edge = x < min ? min : max;
    v *= Math.exp(-(params.edgeFriction ?? 14) * h);
    x = edge + (x - edge) * Math.exp(-(params.edgeReturn ?? 9) * h);
  }
  if (x < min - over) {
    x = min - over;
    v = 0;
  } else if (x > max + over) {
    x = max + over;
    v = 0;
  }
  if (Math.abs(v) < 1e-4) v = 0;
  state.scroll = x;
  state.velocity = v;
  return state;
}

/**
 * Critically damped approach to `target` (exact solution over the step, no overshoot without an
 * opposing initial velocity). Mutates and returns `state`.
 */
export function stepSnap(state: InertiaState, target: number, omega: number, dt: number): InertiaState {
  const h = clampDt(dt);
  const x0 = state.scroll - target;
  const v0 = state.velocity;
  const e = Math.exp(-omega * h);
  const temp = (v0 + omega * x0) * h;
  state.scroll = target + (x0 + temp) * e;
  state.velocity = (v0 - omega * temp) * e;
  return state;
}

/**
 * Rubber-band mapping for direct dragging past an edge: identity inside [min, max], approaching
 * min − overscroll / max + overscroll asymptotically outside.
 */
export function rubberBand(raw: number, min: number, max: number, overscroll: number): number {
  if (!(overscroll > 0)) return clamp(raw, min, max);
  if (raw < min) return min - overscroll * (1 - 1 / (((min - raw) * 0.55) / overscroll + 1));
  if (raw > max) return max + overscroll * (1 - 1 / (((raw - max) * 0.55) / overscroll + 1));
  return raw;
}

/** Inverse of `rubberBand` (for resuming a drag that starts past an edge). */
export function rubberBandInverse(x: number, min: number, max: number, overscroll: number): number {
  if (!(overscroll > 0)) return clamp(x, min, max);
  const limit = (d: number) => {
    const r = clamp(d / overscroll, 0, 1 - 1e-9);
    return ((1 / (1 - r) - 1) * overscroll) / 0.55;
  };
  if (x < min) return min - limit(min - x);
  if (x > max) return max + limit(x - max);
  return x;
}

/** Index of the position closest to `x` (positions sorted ascending); −1 when empty. */
export function nearestIndex(positions: ArrayLike<number>, x: number): number {
  const n = positions.length;
  if (n === 0) return -1;
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (positions[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(positions[lo - 1] - x) <= Math.abs(positions[lo] - x)) return lo - 1;
  return lo;
}
