/**
 * The clothesline's input + motion state machine (pure, no three.js / React). The scene owns one
 * controller, feeds it pointer / wheel / keyboard input from event handlers and calls `frameLine`
 * once per frame; prints and the rope read the result.
 *
 * Modes:
 *   idle  ── pointerdown ──► drag ── release ──► glide (inertia) ── slow ──► snap ──► idle
 *   idle  ── wheel ──► wheel ── 160 ms quiet ──► snap
 *   any   ── arrow / goTo ──► snap (reduced motion: jump straight to idle)
 * Reduced motion: drag moves the line directly, releases without inertia or snapping, arrows jump.
 *
 * `scroll` is the camera x on the line (world units). Dragging the pointer right moves the prints
 * right, i.e. the camera left.
 */
import {
  MAX_SWING_FORCE,
  PRINT_SPRING,
  ROPE_SPRING,
  clamp,
  clampDt,
  nearestIndex,
  rubberBand,
  rubberBandInverse,
  springSettled,
  stepInertia,
  stepSnap,
  stepSpring,
  swingForce,
  windNoise,
  type InertiaParams,
  type InertiaState,
  type SpringInput,
  type SpringState,
} from './physics';

export type LineMode = 'idle' | 'drag' | 'glide' | 'snap' | 'wheel';

/** Pointer travel (CSS px) that turns a press into a drag (no click). */
export const CLICK_SLOP_PX = 6;
export const FRICTION = 3.2;
export const OVERSCROLL = 0.9;
/** Below this speed (world units/s) a glide hands over to the snap spring. */
export const SNAP_SPEED = 1.1;
export const SNAP_OMEGA = 6.5;
export const MAX_SPEED = 26;
const WHEEL_IDLE_MS = 160;
/** A release later than this after the last move carries no velocity. */
const RELEASE_STALE_MS = 90;
/** Smoothing time constants (s) of the measured line velocity / acceleration. */
const VEL_TAU = 0.035;
const ACC_TAU = 0.06;

export interface LineDrag {
  id: number;
  startX: number;
  startY: number;
  lastX: number;
  lastT: number;
  raw: number;
  velocity: number;
  /** true once the pointer travelled more than CLICK_SLOP_PX (or the press stopped a moving line). */
  moved: boolean;
}

export interface LineController {
  positions: number[];
  min: number;
  max: number;
  state: InertiaState;
  mode: LineMode;
  target: number;
  drag: LineDrag;
  wheelAt: number;
  prevScroll: number;
  /** Smoothed camera velocity / acceleration (world units/s, /s²). */
  lineVel: number;
  lineAcc: number;
  time: number;
  springs: SpringState[];
  rope: SpringState;
  nearest: number;
  reported: number;
  hover: number;
  creak: number;
  input: SpringInput;
  params: InertiaParams;
}

export function createLine(positions: number[], start = 0): LineController {
  const min = positions.length ? positions[0] : 0;
  const max = positions.length ? positions[positions.length - 1] : 0;
  const scroll = positions.length ? positions[clamp(Math.round(start), 0, positions.length - 1)] : 0;
  return {
    positions,
    min,
    max,
    state: { scroll, velocity: 0 },
    mode: 'idle',
    target: scroll,
    drag: { id: -1, startX: 0, startY: 0, lastX: 0, lastT: 0, raw: scroll, velocity: 0, moved: false },
    wheelAt: 0,
    prevScroll: scroll,
    lineVel: 0,
    lineAcc: 0,
    time: 0,
    springs: positions.map(() => ({ angle: 0, velocity: 0 })),
    rope: { angle: 0, velocity: 0 },
    nearest: positions.length ? nearestIndex(positions, scroll) : -1,
    reported: -2,
    hover: -1,
    creak: 0,
    input: { force: 0 },
    params: { friction: FRICTION, min, max, overscroll: OVERSCROLL },
  };
}

export function beginDrag(line: LineController, id: number, x: number, y: number, t: number): void {
  if (line.mode === 'drag') return;
  const d = line.drag;
  // Pressing a moving line stops it; that press is not a click.
  d.moved = line.mode === 'glide' && Math.abs(line.state.velocity) > 0.6;
  d.id = id;
  d.startX = x;
  d.startY = y;
  d.lastX = x;
  d.lastT = t;
  d.velocity = 0;
  d.raw = rubberBandInverse(line.state.scroll, line.min, line.max, OVERSCROLL);
  line.state.velocity = 0;
  line.mode = 'drag';
}

export function moveDrag(line: LineController, id: number, x: number, y: number, t: number, pxToWorld: number): void {
  const d = line.drag;
  if (line.mode !== 'drag' || d.id !== id) return;
  const dx = x - d.lastX;
  if (Math.hypot(x - d.startX, y - d.startY) > CLICK_SLOP_PX) d.moved = true;
  d.raw -= dx * pxToWorld;
  line.state.scroll = rubberBand(d.raw, line.min, line.max, OVERSCROLL);
  const dtS = (t - d.lastT) / 1000;
  if (dtS > 0) {
    const inst = (-dx * pxToWorld) / dtS;
    const k = 1 - Math.exp(-dtS / 0.05);
    d.velocity += (inst - d.velocity) * k;
  }
  d.lastX = x;
  d.lastT = t;
}

/** Ends a drag; returns whether it moved (a non-moving release is a tap / click). */
export function endDrag(line: LineController, id: number, t: number, reduced: boolean): boolean {
  const d = line.drag;
  if (line.mode !== 'drag' || d.id !== id) return false;
  d.id = -1;
  const v = t - d.lastT > RELEASE_STALE_MS ? 0 : clamp(d.velocity, -MAX_SPEED, MAX_SPEED);
  if (reduced) {
    line.state.scroll = clamp(line.state.scroll, line.min, line.max);
    line.state.velocity = 0;
    line.mode = 'idle';
  } else {
    line.state.velocity = d.moved ? v : 0;
    line.mode = 'glide';
  }
  return d.moved;
}

export function wheelLine(line: LineController, deltaPx: number, pxToWorld: number, t: number, reduced: boolean): void {
  if (line.mode === 'drag' || !Number.isFinite(deltaPx) || deltaPx === 0) return;
  const raw = rubberBandInverse(line.state.scroll, line.min, line.max, OVERSCROLL) + deltaPx * pxToWorld;
  line.state.scroll = reduced ? clamp(raw, line.min, line.max) : rubberBand(raw, line.min, line.max, OVERSCROLL);
  line.state.velocity = 0;
  line.mode = reduced ? 'idle' : 'wheel';
  line.wheelAt = t;
}

/** Runs the line to print `index` (clamped). Reduced motion jumps. */
export function goTo(line: LineController, index: number, reduced: boolean): void {
  const n = line.positions.length;
  if (!n || line.mode === 'drag') return;
  const i = clamp(Math.round(index), 0, n - 1);
  line.target = line.positions[i];
  if (reduced) {
    line.state.scroll = line.target;
    line.state.velocity = 0;
    line.mode = 'idle';
  } else {
    line.mode = 'snap';
  }
}

/** Index the line is heading to (snap target while snapping, else the centred print). */
export function headingIndex(line: LineController): number {
  const x = line.mode === 'snap' ? line.target : line.state.scroll;
  return nearestIndex(line.positions, x);
}

export function stepBy(line: LineController, dir: -1 | 1, reduced: boolean): void {
  if (!line.positions.length) return;
  goTo(line, headingIndex(line) + dir, reduced);
}

function startSnap(line: LineController, projected: number) {
  const i = nearestIndex(line.positions, projected);
  line.target = i >= 0 ? line.positions[i] : line.state.scroll;
  line.mode = 'snap';
}

export interface FrameOptions {
  reduced: boolean;
  /** SWAY slider 0..1. */
  sway: number;
  /** Timestamp in ms (same clock as the input events). */
  now: number;
}

/**
 * Advances motion and physics by `dt` seconds. Returns true while anything still moves (the scene
 * keeps invalidating the demand frame loop).
 */
export function frameLine(line: LineController, dt: number, opts: FrameOptions): boolean {
  const h = clampDt(dt);
  const s = line.state;
  switch (line.mode) {
    case 'glide':
      stepInertia(s, h, line.params);
      if (Math.abs(s.velocity) < SNAP_SPEED) startSnap(line, s.scroll + s.velocity / FRICTION);
      break;
    case 'wheel':
      if (opts.now - line.wheelAt > WHEEL_IDLE_MS) startSnap(line, s.scroll);
      break;
    case 'snap':
      stepSnap(s, line.target, SNAP_OMEGA, h);
      s.scroll = clamp(s.scroll, line.min - OVERSCROLL, line.max + OVERSCROLL);
      if (Math.abs(s.scroll - line.target) < 1e-4 && Math.abs(s.velocity) < 1e-3) {
        s.scroll = line.target;
        s.velocity = 0;
        line.mode = 'idle';
      }
      break;
    default:
      break;
  }

  // Measured line motion drives the prints (whatever moved the line: drag, glide, wheel, snap).
  if (h > 0) {
    const vel = (s.scroll - line.prevScroll) / h;
    const prevVel = line.lineVel;
    line.lineVel += (vel - line.lineVel) * (1 - Math.exp(-h / VEL_TAU));
    const acc = (line.lineVel - prevVel) / h;
    line.lineAcc += (acc - line.lineAcc) * (1 - Math.exp(-h / ACC_TAU));
    line.time += h;
  }
  line.prevScroll = s.scroll;
  line.nearest = nearestIndex(line.positions, s.scroll);

  let moving = line.mode !== 'idle';
  if (opts.reduced) {
    for (const sp of line.springs) {
      sp.angle = 0;
      sp.velocity = 0;
    }
    line.rope.angle = 0;
    line.rope.velocity = 0;
    line.lineVel = 0;
    line.lineAcc = 0;
    return moving;
  }
  if (h === 0) return moving;

  const sway = clamp(Number.isFinite(opts.sway) ? opts.sway : 0, 0, 1);
  // Prints move across the screen opposite to the camera.
  for (let i = 0; i < line.springs.length; i++) {
    line.input.force = swingForce({ velocity: -line.lineVel, acceleration: -line.lineAcc, sway, time: line.time, seed: i * 1.618 });
    stepSpring(line.springs[i], line.input, PRINT_SPRING, h);
    if (!moving && !springSettled(line.springs[i])) moving = true;
  }
  // Rope: jerks deepen the sag a little, the wind breathes it.
  const jerk = Math.min(Math.abs(line.lineAcc) * 0.05, MAX_SWING_FORCE);
  line.input.force = sway * 2 * (jerk + 0.25 * windNoise(line.time * 1.3, 99));
  stepSpring(line.rope, line.input, ROPE_SPRING, h);
  if (!moving && !springSettled(line.rope, 1e-4)) moving = true;
  return moving;
}

/** Nearest-print change since the last call (−1 when unchanged); for deferred store updates. */
export function takeNearestChange(line: LineController): number {
  if (line.nearest === line.reported || line.nearest < 0) return -1;
  line.reported = line.nearest;
  return line.nearest;
}

/** `line-creak` intensity for the current frame (0 unless dragging). */
export function creakLevel(line: LineController): number {
  if (line.mode !== 'drag') return 0;
  return clamp(Math.abs(line.lineVel) / 8, 0, 1);
}

/** Returns the creak value to send, or −1 when the change is too small to bother the sound engine. */
export function takeCreakChange(line: LineController): number {
  const level = creakLevel(line);
  if (level === line.creak) return -1;
  if (level !== 0 && Math.abs(level - line.creak) < 0.03) return -1;
  line.creak = level;
  return level;
}

export function setHover(line: LineController, index: number): void {
  line.hover = index;
}

export function clearHover(line: LineController, index: number): void {
  if (line.hover === index) line.hover = -1;
}

export function cursorFor(line: LineController): string {
  if (line.mode === 'drag' && line.drag.moved) return 'grabbing';
  if (line.hover >= 0) return 'pointer';
  return 'grab';
}
