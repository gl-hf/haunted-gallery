/**
 * Flashlight helpers shared by the DOM mask and the 3D SpotLight (requirement 3). Pure.
 */

/** Exponential smoothing factor for a frame of `dtMs` with time constant `tauMs` (≈ 80 ms follow). */
export function smoothFactor(dtMs: number, tauMs = 80): number {
  if (!(dtMs > 0)) return 0;
  if (!(tauMs > 0)) return 1;
  return 1 - Math.exp(-dtMs / tauMs);
}

/**
 * Deterministic "tired battery" flicker in [0.8, 1]: a gentle wobble plus short dips a few times a minute.
 * `t` in seconds. Dips last ~90 ms, so the light never flashes more than 3 times per second.
 */
export function flickerNoise(t: number): number {
  const wobble = 0.03 * Math.sin(t * 7.3) + 0.02 * Math.sin(t * 13.1 + 1.7) + 0.015 * Math.sin(t * 23.9 + 0.4);
  // Dip window: a 0.09 s slot every ~4.7 s and a weaker one every ~11.3 s.
  const a = t % 4.7;
  const b = t % 11.3;
  const dip = (a < 0.09 ? 0.12 : 0) + (b > 5 && b < 5.07 ? 0.06 : 0);
  const v = 0.94 + wobble - dip;
  return Math.min(1, Math.max(0.8, v));
}

/** Base clear radius of the DOM flashlight (px); widened by 50% for touch. */
export const FLASHLIGHT_RADIUS_PX = 170;
export const FLASHLIGHT_TOUCH_SCALE = 1.5;

/** True while a 3D scene is mounted (it lights itself with the SpotLight). */
export function hasSceneMounted(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): boolean {
  if (!doc) return false;
  return doc.documentElement.dataset.canvas === 'on' || doc.querySelector('[data-testid="scene-root"]') !== null;
}
