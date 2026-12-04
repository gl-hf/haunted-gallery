/**
 * Ghost behaviour state machine (requirements 4.2–4.6, 9.1). Pure: components only render the state.
 *
 *   hidden --(wait elapsed ∧ spot on screen ∧ host free)--> peek
 *   peek   --(peek timeout)--> hidden
 *   peek   --(pointer within fleeRadius)--> flee
 *   flee   --(fade done)--> hidden
 *   peek | flee --(click)--> caught            (caught is terminal)
 *
 * Under reduced motion the flee phase is rendered as a slower fade in place (no movement).
 * `stay` mode (`?ghosts=now`, e2e): peek immediately, never time out and never flee.
 */
import { between } from '../random';

export type GhostPhase = 'hidden' | 'peek' | 'flee' | 'caught';

export interface GhostState {
  phase: GhostPhase;
  /** ms spent in the current phase */
  elapsed: number;
  /** ms to wait while hidden before the next peek */
  wait: number;
  /** whether the hiding spot is currently on screen */
  onScreen: boolean;
}

export type GhostEvent =
  | { type: 'tick'; dt: number; /** another ghost of the same host is peeking */ blocked?: boolean }
  | { type: 'visible'; visible: boolean }
  | { type: 'pointer'; distance: number }
  | { type: 'click' };

export interface GhostConfig {
  waitMin: number;
  waitMax: number;
  peekMs: number;
  fleeMs: number;
  /** flee duration under reduced motion (fade in place) */
  fleeMsReduced: number;
  /** px on screen */
  fleeRadius: number;
  stay: boolean;
}

export const DEFAULT_GHOST_CONFIG: GhostConfig = {
  waitMin: 5000,
  waitMax: 14000,
  peekMs: 3500,
  fleeMs: 700,
  fleeMsReduced: 1200,
  fleeRadius: 140,
  stay: false,
};

export interface GhostContext {
  rand: () => number;
  reducedMotion: boolean;
  /** Full config (build with ghostConfig()); defaults when omitted. */
  config?: GhostConfig;
}

export function ghostConfig(overrides: Partial<GhostConfig> = {}): GhostConfig {
  return { ...DEFAULT_GHOST_CONFIG, ...overrides };
}

function cfg(ctx: GhostContext): GhostConfig {
  return ctx.config ?? DEFAULT_GHOST_CONFIG;
}

function nextWait(ctx: GhostContext, c: GhostConfig): number {
  return c.stay ? 0 : between(ctx.rand, c.waitMin, c.waitMax);
}

export function initialGhostState(ctx: GhostContext, onScreen = true): GhostState {
  return { phase: 'hidden', elapsed: 0, wait: nextWait(ctx, cfg(ctx)), onScreen };
}

export function fleeDuration(ctx: GhostContext): number {
  const c = cfg(ctx);
  return ctx.reducedMotion ? c.fleeMsReduced : c.fleeMs;
}

/**
 * Allocation-free transition: writes the next state into `out` (which may be `state` itself) and returns it.
 * Frame loops use this; `step` is the pure wrapper.
 */
export function stepInto(out: GhostState, state: GhostState, event: GhostEvent, ctx: GhostContext): GhostState {
  const c = cfg(ctx);
  let { phase, elapsed, wait, onScreen } = state;

  if (phase !== 'caught') {
    switch (event.type) {
      case 'visible':
        onScreen = event.visible;
        break;
      case 'click':
        if (phase === 'peek' || phase === 'flee') {
          phase = 'caught';
          elapsed = 0;
        }
        break;
      case 'pointer':
        if (phase === 'peek' && !c.stay && event.distance < c.fleeRadius) {
          phase = 'flee';
          elapsed = 0;
        }
        break;
      case 'tick': {
        const dt = Number.isFinite(event.dt) && event.dt > 0 ? event.dt : 0;
        if (phase === 'hidden') {
          elapsed = Math.min(elapsed + dt, wait);
          if (elapsed >= wait && (onScreen || c.stay) && !event.blocked) {
            phase = 'peek';
            elapsed = 0;
          }
        } else if (phase === 'peek') {
          elapsed += dt;
          if (!c.stay && elapsed >= c.peekMs) {
            phase = 'hidden';
            elapsed = 0;
            wait = nextWait(ctx, c);
          }
        } else if (phase === 'flee') {
          elapsed += dt;
          if (elapsed >= fleeDuration(ctx)) {
            phase = 'hidden';
            elapsed = 0;
            wait = nextWait(ctx, c);
          }
        }
        break;
      }
    }
  } else if (event.type === 'tick') {
    const dt = Number.isFinite(event.dt) && event.dt > 0 ? event.dt : 0;
    elapsed += dt; // drives the catch dissolve
  }

  out.phase = phase;
  out.elapsed = elapsed;
  out.wait = wait;
  out.onScreen = onScreen;
  return out;
}

/** Pure reducer. */
export function step(state: GhostState, event: GhostEvent, ctx: GhostContext): GhostState {
  return stepInto({ phase: 'hidden', elapsed: 0, wait: 0, onScreen: true }, state, event, ctx);
}

/** Whether the ghost is on screen and catchable. */
export function isCatchable(state: GhostState): boolean {
  return state.phase === 'peek' || state.phase === 'flee';
}
