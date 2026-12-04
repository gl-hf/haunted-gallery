/**
 * Shooting-star scheduler (pure, deterministic, allocation-free after creation).
 * One star at a time; start-to-start gaps are uniform in [minGap, maxGap] seconds; the first one comes early so a
 * short visit (or the demo) sees one. Positions are in view units: x as a fraction of the visible width (−0.5..0.5),
 * y in view-height units (−0.5..0.5, up); the direction is a unit vector pointing down-left or down-right.
 */
import { mulberry32 } from './wrap';

export interface ShootingStarOptions {
  minGap: number;
  maxGap: number;
  firstMin: number;
  firstMax: number;
  minDuration: number;
  maxDuration: number;
}

export const DEFAULT_SHOOTING_STAR_OPTIONS: ShootingStarOptions = {
  minGap: 6,
  maxGap: 15,
  firstMin: 2,
  firstMax: 5,
  minDuration: 0.7,
  maxDuration: 1.3,
};

export interface ShootingStarState {
  /** true while the current star is in flight */
  active: boolean;
  /** 0..1 through the flight (0 when inactive) */
  progress: number;
  /** start time (s) of the current or next star */
  start: number;
  duration: number;
  /** start point: x fraction of width, y view-height units */
  x: number;
  y: number;
  /** unit direction (dirY < 0: falling) */
  dirX: number;
  dirY: number;
  /** distance travelled over the flight, view-height units */
  travel: number;
  /** max trail length, view-height units */
  trail: number;
}

export interface ShootingStarScheduler {
  readonly state: Readonly<ShootingStarState>;
  /** advance to `time` (seconds, frame.time) and return the (shared) state */
  update(time: number): Readonly<ShootingStarState>;
}

export function createShootingStarScheduler(
  seed: number,
  options: ShootingStarOptions = DEFAULT_SHOOTING_STAR_OPTIONS,
): ShootingStarScheduler {
  const o = options;
  const rand = mulberry32(seed);
  const state: ShootingStarState = {
    active: false,
    progress: 0,
    start: 0,
    duration: 1,
    x: 0,
    y: 0,
    dirX: 1,
    dirY: 0,
    travel: 0.4,
    trail: 0.1,
  };
  const range = (a: number, b: number) => a + (b - a) * rand();

  const plan = (start: number) => {
    state.start = start;
    state.duration = range(o.minDuration, o.maxDuration);
    const side = rand() < 0.5 ? -1 : 1; // -1 = travels left
    state.x = range(0.05, 0.42) * -side; // start on the opposite half so it crosses the view
    state.y = range(0.12, 0.44);
    const angle = range(0.22, 0.6); // radians below the horizontal
    state.dirX = Math.cos(angle) * side;
    state.dirY = -Math.sin(angle);
    state.travel = range(0.32, 0.6);
    state.trail = range(0.07, 0.15);
  };

  plan(range(o.firstMin, o.firstMax));
  let lastTime = 0;

  return {
    state,
    update(time) {
      if (time < lastTime) {
        // clock went backwards (scene restarted): schedule afresh
        plan(time + range(o.firstMin, o.firstMax));
      } else if (time > state.start + state.duration + o.maxGap) {
        // long jump (tab hidden): don't replay missed stars, schedule the next one from now
        plan(time + range(o.minGap, o.maxGap));
      }
      lastTime = time;
      while (time >= state.start + state.duration) plan(state.start + range(o.minGap, o.maxGap));
      state.active = time >= state.start;
      state.progress = state.active ? (time - state.start) / state.duration : 0;
      return state;
    },
  };
}
