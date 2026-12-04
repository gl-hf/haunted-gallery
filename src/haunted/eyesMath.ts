/**
 * Watching eyes maths (requirement 6). Pure; used by Eyes.tsx.
 */
export interface Vec2 {
  x: number;
  y: number;
}

/** Pupil travel as a fraction of the eye radius (requirement 6.2). */
export const PUPIL_TRAVEL = 0.35;
/** Distance (px) over which the pupil eases towards its full travel. */
const PUPIL_FALLOFF_PX = 140;

/**
 * Offset of a pupil from its eye centre, pointing towards the pointer and clamped to `maxRadius`.
 * Uses a saturating curve so the pupil eases in instead of snapping: |offset| = maxRadius · d / (d + falloff).
 */
export function pupilOffset(eyeCenter: Vec2, pointer: Vec2, maxRadius: number, out: Vec2 = { x: 0, y: 0 }): Vec2 {
  const dx = pointer.x - eyeCenter.x;
  const dy = pointer.y - eyeCenter.y;
  const d = Math.hypot(dx, dy);
  if (!(d > 1e-9) || !(maxRadius > 0) || !Number.isFinite(d)) {
    out.x = 0;
    out.y = 0;
    return out;
  }
  const mag = Math.min(maxRadius, (maxRadius * d) / (d + PUPIL_FALLOFF_PX));
  out.x = (dx / d) * mag;
  out.y = (dy / d) * mag;
  return out;
}

export const EYE_BLINK_MS = 140;
export const EYE_BLINK_MIN_MS = 3000;
export const EYE_BLINK_MAX_MS = 9000;

/** Delay before the next blink of a pair, in [3000, 9000] ms (requirement 6.3). */
export function nextBlinkDelay(rand: () => number): number {
  const r = Math.min(Math.max(rand(), 0), 1);
  return EYE_BLINK_MIN_MS + (EYE_BLINK_MAX_MS - EYE_BLINK_MIN_MS) * (Number.isFinite(r) ? r : 0.5);
}

/** Eyes retreat when the pointer comes close: 0 inside `near`, 1 beyond `far`, linear between. */
export function eyeVisibility(distance: number, near = 140, far = 420): number {
  if (!(distance > near)) return 0;
  if (distance >= far) return 1;
  return (distance - near) / (far - near);
}
