/**
 * Hall camera rig state and input maths (pure, no three.js / React).
 *
 * The rig is one mutable object owned by HallExperience. Input handlers change its targets,
 * `stepRig` advances it once per frame (exponential damping, inertia, reveal push) and reports
 * whether it is still moving so the scene can keep invalidating the demand frame loop.
 * Angles are unwrapped (continuous) so damping never takes the long way round; wrap them only
 * for lookups (`wrapAngle`).
 */
import {
  type HallLayout,
  arcIndexAt,
  clamp01,
  damp,
  nearestItem,
  turnTowards,
  wrapAngle,
} from './layout';

export const RIG = {
  /** Walking damping (1/s). */
  lambda: 5.5,
  /** Damping while the visitor drags (snappier, follows the hand). */
  dragLambda: 14,
  /** Look-closer flight damping. */
  focusLambda: 3.6,
  /** Inertia decay after a drag (1/s). */
  inertiaDecay: 3.2,
  maxVelocity: 3,
  /** Reveal push duration (s). */
  pushDuration: 1.2,
  /** Pointer parallax (rad at the screen edge). */
  parallax: 0.022,
  parallaxLambda: 3,
  epsilon: 1e-4,
} as const;

export interface HallRig {
  /** Current unwrapped view angle. */
  yaw: number;
  /** Where the view angle is heading (unwrapped). */
  targetYaw: number;
  /** 0 = walking pose, 1 = look-closer pose. */
  closer: number;
  /** Focused item index, −1 = walking. */
  focusIndex: number;
  /** Last focused item (the pose to blend from while stepping back). */
  focusFrom: number;
  /** Inertia velocity (rad/s) applied to `targetYaw` after a drag. */
  velocity: number;
  dragging: boolean;
  /** Reveal push progress 0..1 (1 = settled) and whether it is running. */
  push: number;
  pushing: boolean;
  /** Damped pointer parallax offsets (rad). */
  lookX: number;
  lookY: number;
  pointerX: number;
  pointerY: number;
  reduced: boolean;
  /** Last values reported to the overlay (dedupe). */
  reportedSeries: number;
  reportedFacing: number;
}

export function createRig(yaw: number, opts: { focusIndex?: number; push?: number; reduced?: boolean } = {}): HallRig {
  const focusIndex = opts.focusIndex ?? -1;
  return {
    yaw,
    targetYaw: yaw,
    closer: focusIndex >= 0 ? 1 : 0,
    focusIndex,
    focusFrom: focusIndex,
    velocity: 0,
    dragging: false,
    push: opts.push ?? 1,
    pushing: false,
    lookX: 0,
    lookY: 0,
    pointerX: 0,
    pointerY: 0,
    reduced: opts.reduced ?? false,
    reportedSeries: -2,
    reportedFacing: -2,
  };
}

/** Advances the rig by `dt` seconds. Returns true while anything is still moving. */
export function stepRig(rig: HallRig, dt: number): boolean {
  const focusTarget = rig.focusIndex >= 0 ? 1 : 0;
  if (!rig.dragging && rig.velocity !== 0) {
    if (rig.reduced) rig.velocity = 0;
    else {
      rig.targetYaw += rig.velocity * dt;
      rig.velocity *= Math.exp(-RIG.inertiaDecay * dt);
      if (Math.abs(rig.velocity) < 0.01) rig.velocity = 0;
    }
  }
  if (rig.reduced) {
    rig.yaw = rig.targetYaw;
    rig.closer = focusTarget;
    rig.lookX = 0;
    rig.lookY = 0;
    rig.push = 1;
    rig.pushing = false;
    return rig.velocity !== 0;
  }
  const lambda = rig.dragging ? RIG.dragLambda : rig.focusIndex >= 0 ? RIG.focusLambda : RIG.lambda;
  rig.yaw = damp(rig.yaw, rig.targetYaw, lambda, dt);
  if (Math.abs(rig.yaw - rig.targetYaw) < RIG.epsilon) rig.yaw = rig.targetYaw;
  rig.closer = damp(rig.closer, focusTarget, RIG.focusLambda, dt);
  if (Math.abs(rig.closer - focusTarget) < RIG.epsilon) rig.closer = focusTarget;

  const lx = rig.pointerX * RIG.parallax;
  const ly = rig.pointerY * RIG.parallax * 0.5;
  rig.lookX = damp(rig.lookX, lx, RIG.parallaxLambda, dt);
  rig.lookY = damp(rig.lookY, ly, RIG.parallaxLambda, dt);
  if (Math.abs(rig.lookX - lx) < RIG.epsilon) rig.lookX = lx;
  if (Math.abs(rig.lookY - ly) < RIG.epsilon) rig.lookY = ly;

  if (rig.pushing) {
    rig.push = clamp01(rig.push + dt / RIG.pushDuration);
    if (rig.push >= 1) rig.pushing = false;
  }
  return (
    rig.yaw !== rig.targetYaw ||
    rig.closer !== focusTarget ||
    rig.velocity !== 0 ||
    rig.pushing ||
    rig.lookX !== lx ||
    rig.lookY !== ly
  );
}

/** Adds an unwrapped yaw delta (wheel / drag). Stops inertia. */
export function walkBy(rig: HallRig, delta: number): void {
  if (!Number.isFinite(delta)) return;
  rig.targetYaw += delta;
  if (rig.reduced) rig.yaw = rig.targetYaw;
}

export function setTargetYaw(rig: HallRig, yaw: number): void {
  rig.velocity = 0;
  rig.targetYaw = yaw;
  if (rig.reduced) rig.yaw = yaw;
}

export function setDragging(rig: HallRig, dragging: boolean, releaseVelocity = 0): void {
  rig.dragging = dragging;
  rig.velocity = dragging || rig.reduced ? 0 : Math.max(-RIG.maxVelocity, Math.min(RIG.maxVelocity, releaseVelocity));
}

export function setFocus(rig: HallRig, index: number, layout: HallLayout): void {
  const item = layout.items[index];
  if (!item) return unfocus(rig);
  rig.focusIndex = index;
  rig.focusFrom = index;
  setTargetYaw(rig, turnTowards(rig.targetYaw, item.angle, 0));
  if (rig.reduced) rig.closer = 1;
}

export function unfocus(rig: HallRig): void {
  rig.focusIndex = -1;
  if (rig.reduced) rig.closer = 0;
}

export function setPointer(rig: HallRig, x: number, y: number): void {
  rig.pointerX = Number.isFinite(x) ? x : 0;
  rig.pointerY = Number.isFinite(y) ? y : 0;
}

export function setReduced(rig: HallRig, reduced: boolean): void {
  rig.reduced = reduced;
}

export function startPush(rig: HallRig): void {
  if (rig.push < 1 && !rig.pushing && !rig.reduced) rig.pushing = true;
}

export function resetPush(rig: HallRig, push: number): void {
  rig.push = clamp01(push);
  rig.pushing = false;
}

/** Marks values as reported; returns true if either changed. */
export function markReported(rig: HallRig, series: number, facing: number): boolean {
  if (rig.reportedSeries === series && rig.reportedFacing === facing) return false;
  rig.reportedSeries = series;
  rig.reportedFacing = facing;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Steps and keys

/** Target yaw of the neighbouring painting (dir ±1), turning in that direction. */
export function stepItemYaw(yaw: number, dir: -1 | 1, layout: HallLayout): number | null {
  const n = layout.items.length;
  if (n === 0) return null;
  const current = nearestItem(wrapAngle(yaw), layout.items);
  const next = layout.items[(current + dir + n) % n];
  if (n === 1) return turnTowards(yaw, next.angle, 0);
  return turnTowards(yaw, next.angle, dir);
}

/** Index of the neighbouring painting (dir ±1) from the one nearest `yaw`. */
export function stepItemIndex(yaw: number, dir: -1 | 1, layout: HallLayout): number {
  const n = layout.items.length;
  if (n === 0) return -1;
  return (nearestItem(wrapAngle(yaw), layout.items) + dir + n) % n;
}

/** Target yaw of the neighbouring series sector's centre (dir ±1, wrapping), turning in that direction. */
export function stepSeriesYaw(yaw: number, dir: -1 | 1, layout: HallLayout): number | null {
  const arcs = layout.seriesArcs;
  if (arcs.length === 0) return null;
  const current = arcIndexAt(wrapAngle(yaw), arcs);
  const next = arcs[(current + dir + arcs.length) % arcs.length];
  // Land on a painting rather than on the bare wall between two niches.
  const landing = layout.items[nearestItem(next.center, layout.items)];
  const dest = landing && landing.seriesIndex === next.seriesIndex ? landing.angle : next.center;
  if (arcs.length === 1) return turnTowards(yaw, dest, 0);
  return turnTowards(yaw, dest, dir);
}

/**
 * Keyboard walking: ArrowRight / ArrowLeft → next / previous painting, PageDown / PageUp →
 * next / previous series. Returns the new unwrapped target yaw, or null if the key is not handled.
 */
export function nextYawForKey(key: string, yaw: number, layout: HallLayout): number | null {
  switch (key) {
    case 'ArrowRight':
      return stepItemYaw(yaw, 1, layout);
    case 'ArrowLeft':
      return stepItemYaw(yaw, -1, layout);
    case 'PageDown':
      return stepSeriesYaw(yaw, 1, layout);
    case 'PageUp':
      return stepSeriesYaw(yaw, -1, layout);
    default:
      return null;
  }
}

export type HallKeyAction =
  | { type: 'walk'; yaw: number }
  | { type: 'focus'; index: number }
  | { type: 'open'; index: number }
  | { type: 'unfocus' };

/**
 * Full keyboard mapping. While a painting is focused, arrows look closer at the neighbour,
 * Enter opens it and Escape steps back; otherwise Enter looks closer at the facing painting.
 */
export function keyAction(key: string, state: { yaw: number; focusIndex: number }, layout: HallLayout): HallKeyAction | null {
  const focused = state.focusIndex >= 0 && state.focusIndex < layout.items.length;
  if (key === 'Escape') return focused ? { type: 'unfocus' } : null;
  if (key === 'Enter') {
    if (focused) return { type: 'open', index: state.focusIndex };
    const i = nearestItem(wrapAngle(state.yaw), layout.items);
    return i >= 0 ? { type: 'focus', index: i } : null;
  }
  if (focused && (key === 'ArrowRight' || key === 'ArrowLeft')) {
    const n = layout.items.length;
    return { type: 'focus', index: (state.focusIndex + (key === 'ArrowRight' ? 1 : -1) + n) % n };
  }
  const yaw = nextYawForKey(key, state.yaw, layout);
  return yaw === null ? null : { type: 'walk', yaw };
}
