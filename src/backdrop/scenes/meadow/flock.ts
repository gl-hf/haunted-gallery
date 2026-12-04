/**
 * Pure behaviour model for the meadow's sheep (no three.js, no DOM).
 *
 * Each sheep wanders in the meadow's ground band in panorama space: x wraps every `period` units (one panorama turn),
 * y is the feet height in scene units and always stays inside [yMin, yMax]. The flock keeps near its `home`.
 *
 *   graze ⇄ walk ⇄ idle ⇄ graze        (timers, seeded randomness)
 *   graze | walk | idle | rest → startled   (cursor within `radius`)
 *   startled → flee                     (after `startledTime`)
 *   flee → graze | idle | walk          (after `fleeMinTime`, once the cursor is farther than `calmRadius`)
 *   night: walk to a huddle slot → rest (lying down); day again: rest → idle
 *
 * `stepFlock` mutates the flock in place and allocates nothing, so it runs every frame.
 */
import { FLOCK, FRAME } from './config';

export type SheepState = 'graze' | 'walk' | 'idle' | 'rest' | 'startled' | 'flee';

/** Allowed transitions (a sheep may also stay in its current state). */
export const TRANSITIONS: Readonly<Record<SheepState, readonly SheepState[]>> = {
  graze: ['walk', 'idle', 'rest', 'startled'],
  walk: ['graze', 'idle', 'rest', 'startled'],
  idle: ['graze', 'walk', 'rest', 'startled'],
  rest: ['idle', 'walk', 'startled'],
  startled: ['flee'],
  flee: ['graze', 'idle', 'walk'],
};

export interface Sheep {
  /** panorama x in [0, period) */
  x: number;
  /** feet y in [yMin, yMax] */
  y: number;
  /** unit movement direction */
  dirX: number;
  dirY: number;
  /** sprite facing: 1 = right, −1 = left */
  facing: 1 | -1;
  state: SheepState;
  /** seconds left in the current state */
  timer: number;
  /** seconds spent in the current state */
  stateTime: number;
  /** walk-cycle phase in frames */
  phase: number;
  /** per-sheep constant 0..1 (chewing rhythm, pace) */
  seed: number;
  /** night huddle slot (panorama x, feet y) */
  slotX: number;
  slotY: number;
  /** atlas frame to draw */
  frame: number;
}

export interface FlockOptions {
  count: number;
  period: number;
  home: number;
  /** sheep farther than this from home walk back towards it */
  homeRange: number;
  yMin: number;
  yMax: number;
  /** startle radius (scene units) */
  radius: number;
  /** a fleeing sheep calms down only once the cursor is farther than this */
  calmRadius: number;
  /** speeds in scene units / s at the near edge of the band (scaled down with distance) */
  walkSpeed: number;
  fleeSpeed: number;
  startledTime: number;
  fleeMinTime: number;
  /** sprite size ratio far / near (perspective), scales speeds */
  farScale: number;
}

export const DEFAULT_FLOCK_OPTIONS: FlockOptions = {
  count: FLOCK.count,
  period: FLOCK.period,
  home: FLOCK.home,
  homeRange: FLOCK.homeRange,
  yMin: FLOCK.yMin,
  yMax: FLOCK.yMax,
  radius: 0.12,
  calmRadius: 0.2,
  walkSpeed: 0.032,
  fleeSpeed: 0.2,
  startledTime: 0.45,
  fleeMinTime: 1.3,
  farScale: FLOCK.sizeFar / FLOCK.sizeNear,
};

export interface Flock {
  sheep: Sheep[];
  opts: FlockOptions;
  /** mulberry32 state */
  rng: number;
}

/** Cursor in panorama space; `active` false when there is no pointer (or under reduced motion). */
export interface FlockCursor {
  x: number;
  y: number;
  active: boolean;
}

const ARRIVE = 0.012;

// ---------------------------------------------------------------------------------------------------------------
// helpers

function rand(f: Flock): number {
  f.rng = (f.rng + 0x6d2b79f5) >>> 0;
  let t = f.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const range = (f: Flock, a: number, b: number) => a + (b - a) * rand(f);

/** x modulo `period`, in [0, period) */
export function wrap(x: number, period: number): number {
  const r = x % period;
  if (r >= 0) return r;
  const w = r + period;
  return w < period ? w : 0; // r tiny negative: r + period rounds up to period
}

/** shortest signed offset on a circle of length `period`, in [−period/2, period/2) */
export function wrapDelta(d: number, period: number): number {
  return wrap(d + period / 2, period) - period / 2;
}

/** 1 at the near (bottom) edge of the band … `farScale` at the far (top) edge */
export function depthScale(y: number, o: Pick<FlockOptions, 'yMin' | 'yMax' | 'farScale'>): number {
  const t = Math.min(1, Math.max(0, (y - o.yMin) / (o.yMax - o.yMin)));
  return 1 + (o.farScale - 1) * t;
}

/** Wrapped distance between a sheep and a point (scene units). */
export function distanceTo(s: Pick<Sheep, 'x' | 'y'>, px: number, py: number, period: number): number {
  const dx = wrapDelta(s.x - px, period);
  const dy = s.y - py;
  return Math.sqrt(dx * dx + dy * dy);
}

function setFacing(s: Sheep): void {
  if (s.dirX > 0.05) s.facing = 1;
  else if (s.dirX < -0.05) s.facing = -1;
}

/** Points the sheep at its huddle slot; returns the remaining distance. */
function steerToSlot(s: Sheep, period: number): number {
  const dx = wrapDelta(s.slotX - s.x, period);
  const dy = s.slotY - s.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d > 1e-9) {
    s.dirX = dx / d;
    s.dirY = dy / d;
    setFacing(s);
  }
  return d;
}

function enter(f: Flock, s: Sheep, state: SheepState, night: boolean): void {
  const o = f.opts;
  s.state = state;
  s.stateTime = 0;
  switch (state) {
    case 'graze':
      s.timer = range(f, 3, 8);
      break;
    case 'idle':
      s.timer = range(f, 1.2, 3);
      break;
    case 'rest':
      s.timer = range(f, 8, 16);
      break;
    case 'walk': {
      if (night) {
        s.timer = 60; // walk home until arrival
        steerToSlot(s, o.period);
        break;
      }
      s.timer = range(f, 2, 5);
      const off = wrapDelta(s.x - o.home, o.period);
      let sx = rand(f) < 0.5 ? -1 : 1;
      if (Math.abs(off) > o.homeRange) sx = off > 0 ? -1 : 1; // drift back towards home
      const dx = sx * range(f, 0.85, 1);
      const dy = range(f, -0.45, 0.45);
      const n = Math.hypot(dx, dy);
      s.dirX = dx / n;
      s.dirY = dy / n;
      setFacing(s);
      break;
    }
    case 'startled':
      s.timer = o.startledTime;
      break;
    case 'flee':
      s.timer = o.fleeMinTime;
      break;
  }
}

/** What a calm sheep does next when its timer runs out. */
function nextCalm(f: Flock, s: Sheep, night: boolean): void {
  if (night) {
    const d = distanceTo(s, s.slotX, s.slotY, f.opts.period);
    enter(f, s, d > ARRIVE ? 'walk' : 'rest', night);
    return;
  }
  const r = rand(f);
  switch (s.state) {
    case 'graze':
      enter(f, s, r < 0.6 ? 'walk' : 'idle', night);
      break;
    case 'idle':
      enter(f, s, r < 0.65 ? 'graze' : 'walk', night);
      break;
    case 'walk':
      enter(f, s, r < 0.7 ? 'graze' : 'idle', night);
      break;
    case 'flee':
      enter(f, s, r < 0.6 ? 'graze' : 'idle', night);
      break;
    default:
      enter(f, s, 'idle', night);
  }
}

/** Direction straight away from the cursor, flattened (mostly horizontal, never purely vertical). */
function fleeDirection(s: Sheep, dx: number, dy: number, dist: number): void {
  let ux: number;
  let uy: number;
  if (dist < 1e-6) {
    ux = s.facing;
    uy = 0;
  } else {
    ux = dx / dist;
    uy = dy / dist;
  }
  const sx = ux > 0 ? 1 : ux < 0 ? -1 : s.facing;
  const ax = sx * Math.max(Math.abs(ux), 0.6);
  const ay = uy * 0.6;
  const n = Math.hypot(ax, ay);
  s.dirX = ax / n;
  s.dirY = ay / n;
  s.facing = s.dirX >= 0 ? 1 : -1;
}

function updateFrame(s: Sheep): void {
  switch (s.state) {
    case 'walk':
    case 'flee':
      s.frame = FRAME.walk0 + (Math.floor(s.phase) % FRAME.walkCount);
      break;
    case 'graze': {
      // chew in bursts (~2.6 chews/s), then rest on the first frame
      const burst = (s.stateTime * 0.35 + s.seed) % 1 < 0.6;
      s.frame = FRAME.graze0 + (burst ? Math.floor(s.stateTime * 2.6 + s.seed * 7) % FRAME.grazeCount : 0);
      break;
    }
    case 'idle':
      s.frame = FRAME.idle;
      break;
    case 'rest':
      s.frame = FRAME.rest;
      break;
    case 'startled':
      s.frame = FRAME.startled;
      break;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// public API

export function createFlock(seed: number, opts: Partial<FlockOptions> = {}): Flock {
  const o: FlockOptions = { ...DEFAULT_FLOCK_OPTIONS, ...opts };
  const f: Flock = { sheep: [], opts: o, rng: seed >>> 0 };
  const spread = Math.min(o.homeRange, o.period / 2);
  const band = o.yMax - o.yMin;
  for (let i = 0; i < o.count; i++) {
    // stratified around home so the flock is spread out but not regular
    const t = (i + range(f, 0.15, 0.85)) / o.count;
    const s: Sheep = {
      x: wrap(o.home + (t * 2 - 1) * spread, o.period),
      y: o.yMin + band * range(f, 0.05, 0.95),
      dirX: 1,
      dirY: 0,
      facing: rand(f) < 0.5 ? -1 : 1,
      state: 'graze',
      timer: 0,
      stateTime: 0,
      phase: range(f, 0, 6),
      seed: rand(f),
      // huddle: two loose rows just left and right of home, in the nearer half of the band
      slotX: wrap(o.home + (i - (o.count - 1) / 2) * 0.062 + range(f, -0.015, 0.015), o.period),
      slotY: o.yMin + band * ((i % 2 ? 0.42 : 0.2) + range(f, -0.06, 0.06)),
      frame: FRAME.graze0,
    };
    f.sheep.push(s);
    const r = rand(f);
    enter(f, s, r < 0.6 ? 'graze' : r < 0.8 ? 'idle' : 'walk', false);
    s.timer *= range(f, 0.2, 1); // desynchronise the first transitions
    updateFrame(s);
  }
  return f;
}

/**
 * Advances the flock by `dt` seconds. `cursor` is in panorama space (see `pointerToPanorama`). At `night` the sheep
 * walk to their huddle slots and lie down. Mutates in place, allocates nothing.
 */
export function stepFlock(f: Flock, dt: number, cursor: FlockCursor, night = false): void {
  const o = f.opts;
  for (let i = 0; i < f.sheep.length; i++) {
    const s = f.sheep[i];
    const dx = wrapDelta(s.x - cursor.x, o.period);
    const dy = s.y - cursor.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const near = cursor.active && dist < o.radius;
    s.stateTime += dt;
    s.timer -= dt;

    if (near && (s.state === 'graze' || s.state === 'walk' || s.state === 'idle' || s.state === 'rest')) {
      enter(f, s, 'startled', night);
      fleeDirection(s, dx, dy, dist); // face away at once: the startled pose anticipates the bolt
    }

    const scale = depthScale(s.y, o);
    let speed = 0;
    switch (s.state) {
      case 'graze':
      case 'idle':
        if (s.timer <= 0 || (night && s.stateTime > 0.6 + s.seed * 2)) nextCalm(f, s, night);
        break;
      case 'rest':
        if (!night && s.timer > 2.5) s.timer = 0.3 + s.seed * 2.2; // morning: get up one by one
        if (s.timer <= 0) {
          if (!night) enter(f, s, 'idle', night);
          else nextCalm(f, s, night);
        }
        break;
      case 'walk':
        speed = o.walkSpeed * (0.8 + 0.4 * s.seed) * (night ? 1.5 : 1);
        s.phase += dt * (night ? 9 : 7);
        if (night) {
          if (steerToSlot(s, o.period) <= ARRIVE) {
            enter(f, s, 'rest', night);
            speed = 0;
          }
        } else if (s.timer <= 0) nextCalm(f, s, night);
        break;
      case 'startled':
        if (s.timer <= 0) enter(f, s, 'flee', night);
        break;
      case 'flee': {
        if (cursor.active) fleeDirection(s, dx, dy, dist);
        const calm = !cursor.active || dist > o.calmRadius;
        // slow down towards the end of the minimum flee time once the cursor is far
        const ease = calm ? Math.min(1, Math.max(0.35, (s.timer + 0.5) / 0.8)) : 1;
        speed = o.fleeSpeed * ease;
        s.phase += dt * 15 * ease;
        if (near) s.timer = Math.max(s.timer, o.fleeMinTime * 0.5);
        if (s.timer <= 0 && calm) {
          if (night) enter(f, s, 'walk', night);
          else nextCalm(f, s, night);
          speed = 0;
        }
        break;
      }
    }

    if (speed > 0) {
      const step = Math.min(speed * scale * dt, s.state === 'walk' && night ? distanceTo(s, s.slotX, s.slotY, o.period) : Infinity);
      s.x = wrap(s.x + s.dirX * step, o.period);
      let ny = s.y + s.dirY * step;
      if (ny < o.yMin || ny > o.yMax) {
        ny = ny < o.yMin ? o.yMin : o.yMax;
        if (s.state === 'walk' && !night) s.dirY = -s.dirY; // bounce off the band edge
      }
      s.y = ny;
    }
    updateFrame(s);
  }
}

/** Puts the flock straight into its night huddle (page loaded at night). */
export function settleFlock(f: Flock): void {
  for (const s of f.sheep) {
    s.x = s.slotX;
    s.y = s.slotY;
    s.state = 'rest';
    s.stateTime = 0;
    s.timer = 8 + s.seed * 8;
    s.facing = s.seed < 0.5 ? -1 : 1;
    s.frame = FRAME.rest;
  }
}

/** Reduced motion: a still picture. Day: every sheep grazes where it stands. Night: the huddle. */
export function freezeFlock(f: Flock, night = false): void {
  if (night) return settleFlock(f);
  for (const s of f.sheep) {
    s.state = 'graze';
    s.stateTime = 0;
    s.frame = FRAME.graze0;
  }
}

/**
 * Converts the pointer (NDC, −1..1) to the meadow's panorama space.
 * `shiftX` is how far the layer is scrolled (pan + parallax), `offsetY` its vertical parallax offset.
 * Writes into `out` (no allocation).
 */
export function pointerToPanorama(
  ndcX: number,
  ndcY: number,
  aspect: number,
  shiftX: number,
  offsetY: number,
  period: number,
  out: FlockCursor,
): FlockCursor {
  out.x = wrap(ndcX * aspect * 0.5 + shiftX, period);
  out.y = ndcY * 0.5 - offsetY;
  return out;
}

/** Screen x (scene units, centred on 0) of a panorama x for a layer scrolled by `shiftX`. */
export function panoramaToScreenX(x: number, shiftX: number, period: number): number {
  return wrapDelta(x - shiftX, period);
}
