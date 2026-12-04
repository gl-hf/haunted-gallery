/**
 * Midnight auto-switch (requirements 2.3–2.5).
 *
 * One timer is armed for the next boundary: local 00:00 (switch to haunted with a flicker) or local 05:00
 * (back to light). When it fires and no explicit user choice is active, the theme changes; either way the
 * scheduler re-arms for the following boundary. Boundaries are built from calendar fields, so DST days
 * (23 h / 25 h) are handled by `nextMidnight`.
 */
import { HAUNT_END_HOUR, isChoiceActive, isHauntingHour, nextMidnight, type ThemeChoice } from '@/lib/theme';
import { useThemeStore } from '@/stores/theme';

export type BoundaryKind = 'midnight' | 'morning';

/** Milliseconds from `now` to the next local midnight (strictly after `now`). */
export function msUntilNextMidnight(now: Date): number {
  return nextMidnight(now).getTime() - now.getTime();
}
/** Alias used by the spec. */
export const msUntilMidnight = msUntilNextMidnight;

/** Next local 05:00 strictly after `now`. */
export function nextMorning(now: Date): Date {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), HAUNT_END_HOUR, 0, 0, 0);
  if (today.getTime() > now.getTime()) return today;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, HAUNT_END_HOUR, 0, 0, 0);
}

/** The earlier of the next midnight and the next 05:00. */
export function nextBoundary(now: Date): { kind: BoundaryKind; at: Date } {
  const m = nextMidnight(now);
  const d = nextMorning(now);
  return m.getTime() <= d.getTime() ? { kind: 'midnight', at: m } : { kind: 'morning', at: d };
}

type TimerHandle = unknown;

export interface MidnightSchedulerOptions {
  /** Clock (default `() => new Date()`). */
  now?: () => Date;
  setTimeout?: (fn: () => void, ms: number) => TimerHandle;
  clearTimeout?: (handle: TimerHandle) => void;
  /** Current explicit choice (default: theme store). */
  getChoice?: () => ThemeChoice | null;
  /** Default: `applyAuto('haunted', { flicker: true })`. */
  onMidnight?: () => void;
  /** Default: back to light (if currently haunted). */
  onMorning?: () => void;
}

export interface MidnightScheduler {
  start(): void;
  stop(): void;
  /** Re-arm from the current clock (after visibility change, sleep, clock change). */
  rearm(): void;
  /** Epoch ms of the armed boundary, or null when stopped. */
  readonly nextAt: number | null;
  readonly nextKind: BoundaryKind | null;
}

/** Tolerance for timers that fire slightly early (clock adjustments, coarse timers). */
const EARLY_TOLERANCE_MS = 1000;

export function defaultOnMidnight() {
  useThemeStore.getState().applyAuto('haunted', { flicker: true });
}

export function defaultOnMorning() {
  const st = useThemeStore.getState();
  if (st.theme !== 'light') st.applyAuto('light');
}

export function createMidnightScheduler(opts: MidnightSchedulerOptions = {}): MidnightScheduler {
  const now = opts.now ?? (() => new Date());
  const set = opts.setTimeout ?? ((fn: () => void, ms: number) => globalThis.setTimeout(fn, ms));
  const clear = opts.clearTimeout ?? ((h: TimerHandle) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>));
  const getChoice = opts.getChoice ?? (() => useThemeStore.getState().choice);
  const onMidnight = opts.onMidnight ?? defaultOnMidnight;
  const onMorning = opts.onMorning ?? defaultOnMorning;

  let handle: TimerHandle | null = null;
  let nextAt: number | null = null;
  let nextKind: BoundaryKind | null = null;
  let running = false;

  const disarm = () => {
    if (handle !== null) clear(handle);
    handle = null;
    nextAt = null;
    nextKind = null;
  };

  const arm = () => {
    disarm();
    if (!running) return;
    const t = now();
    const b = nextBoundary(t);
    nextAt = b.at.getTime();
    nextKind = b.kind;
    handle = set(fire, Math.max(0, nextAt - t.getTime()));
  };

  function fire() {
    handle = null;
    if (!running || nextAt === null || nextKind === null) return;
    const t = now();
    if (t.getTime() < nextAt - EARLY_TOLERANCE_MS) {
      arm(); // fired early: just wait for the real boundary
      return;
    }
    const kind = nextKind;
    // A timer delayed by sleep may fire long after its boundary; only act if the hour still matches.
    const hourMatches = kind === 'midnight' ? isHauntingHour(t) : !isHauntingHour(t);
    if (hourMatches && !isChoiceActive(getChoice(), t)) {
      if (kind === 'midnight') onMidnight();
      else onMorning();
    }
    arm();
  }

  return {
    start() {
      running = true;
      arm();
    },
    stop() {
      running = false;
      disarm();
    },
    rearm: arm,
    get nextAt() {
      return nextAt;
    },
    get nextKind() {
      return nextKind;
    },
  };
}

/** Countdown labels for the `?haunt=midnight` demo HUD: "23:59:57" … "00:00:00". */
export const DEMO_COUNTDOWN = ['23:59:57', '23:59:58', '23:59:59', '00:00:00'] as const;
/** Delay between entering and the simulated midnight. */
export const DEMO_MIDNIGHT_DELAY_MS = 3000;
