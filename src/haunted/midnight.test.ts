// DST cases need a zone with transitions; Node honours TZ changes at runtime.
process.env.TZ = 'America/New_York';

import fc from 'fast-check';
import { THEME_STORAGE_KEY } from '@/lib/theme';
import { useThemeStore } from '@/stores/theme';
import { createMidnightScheduler, msUntilNextMidnight, nextBoundary, nextMorning } from './midnight';
import { parseHauntFlags } from './flags';

const H = 3_600_000;

function resetTheme() {
  useThemeStore.setState({ theme: 'light', choice: null, flickering: false });
  document.documentElement.dataset.theme = 'light';
}

describe('msUntilNextMidnight', () => {
  it('counts to the next local midnight', () => {
    expect(msUntilNextMidnight(new Date(2026, 9, 31, 23, 59, 57))).toBe(3000);
    expect(msUntilNextMidnight(new Date(2026, 9, 31, 12, 0, 0))).toBe(12 * H);
  });

  it('is strictly positive at midnight itself (the next one)', () => {
    expect(msUntilNextMidnight(new Date(2026, 5, 1, 0, 0, 0))).toBe(24 * H);
  });

  it('handles the spring-forward day (23 h)', () => {
    // 2026-03-08: clocks jump 02:00 -> 03:00 in New York.
    expect(new Date(2026, 2, 8, 12).getTimezoneOffset()).not.toBe(new Date(2026, 2, 7, 12).getTimezoneOffset());
    expect(msUntilNextMidnight(new Date(2026, 2, 8, 0, 0, 0))).toBe(23 * H);
  });

  it('handles the fall-back day (25 h)', () => {
    // 2026-11-01: clocks fall back 02:00 -> 01:00.
    expect(msUntilNextMidnight(new Date(2026, 10, 1, 0, 0, 0))).toBe(25 * H);
  });

  it('property: result lands on a local 00:00:00.000 within (0, 25h]', () => {
    fc.assert(
      fc.property(fc.integer({ min: Date.UTC(2020, 0, 1), max: Date.UTC(2035, 0, 1) }), (ms) => {
        const now = new Date(ms);
        const d = msUntilNextMidnight(now);
        const at = new Date(ms + d);
        return d > 0 && d <= 25 * H && at.getHours() === 0 && at.getMinutes() === 0 && at.getSeconds() === 0;
      }),
    );
  });
});

describe('nextMorning / nextBoundary', () => {
  it('picks 05:00 during the haunting hours and midnight otherwise', () => {
    expect(nextMorning(new Date(2026, 9, 31, 3, 0)).getHours()).toBe(5);
    expect(nextBoundary(new Date(2026, 9, 31, 3, 0)).kind).toBe('morning');
    expect(nextBoundary(new Date(2026, 9, 31, 5, 0)).kind).toBe('midnight');
    expect(nextBoundary(new Date(2026, 9, 31, 22, 0)).kind).toBe('midnight');
    expect(nextMorning(new Date(2026, 9, 31, 5, 0)).getDate()).toBe(1); // next day (Nov 1)
  });
});

describe('createMidnightScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetTheme();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('switches to haunted with a flicker at midnight and re-arms for 05:00', () => {
    vi.setSystemTime(new Date(2026, 9, 31, 23, 59, 0));
    const s = createMidnightScheduler();
    s.start();
    expect(s.nextKind).toBe('midnight');
    vi.advanceTimersByTime(59_000);
    expect(useThemeStore.getState().theme).toBe('light');
    vi.advanceTimersByTime(1_000);
    expect(useThemeStore.getState().theme).toBe('haunted');
    expect(useThemeStore.getState().flickering).toBe(true);
    expect(document.documentElement.dataset.theme).toBe('haunted');
    expect(s.nextKind).toBe('morning');
    s.stop();
  });

  it('returns to light at 05:00 and keeps rescheduling daily', () => {
    vi.setSystemTime(new Date(2026, 9, 20, 23, 0, 0)); // a normal 24 h day
    const onMidnight = vi.fn();
    const onMorning = vi.fn();
    const s = createMidnightScheduler({ onMidnight, onMorning });
    s.start();
    vi.advanceTimersByTime(H); // 00:00
    expect(onMidnight).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5 * H); // 05:00
    expect(onMorning).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(19 * H); // next midnight
    expect(onMidnight).toHaveBeenCalledTimes(2);
    s.stop();
  });

  it('default morning handler restores light', () => {
    vi.setSystemTime(new Date(2026, 10, 1, 4, 59, 59));
    useThemeStore.setState({ theme: 'haunted' });
    const s = createMidnightScheduler();
    s.start();
    vi.advanceTimersByTime(1000);
    expect(useThemeStore.getState().theme).toBe('light');
    s.stop();
  });

  it('keeps the theme when a user choice is active, and re-arms', () => {
    vi.setSystemTime(new Date(2026, 9, 31, 22, 0, 0));
    useThemeStore.getState().choose('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).not.toBeNull();
    const s = createMidnightScheduler();
    s.start();
    vi.advanceTimersByTime(2 * H);
    expect(useThemeStore.getState().theme).toBe('light');
    expect(useThemeStore.getState().flickering).toBe(false);
    expect(s.nextKind).toBe('morning');
    s.stop();
  });

  it('a choice made yesterday no longer blocks tonight (expired at noon)', () => {
    vi.setSystemTime(new Date(2026, 9, 30, 23, 0, 0));
    useThemeStore.getState().choose('light'); // expires 2026-10-31 12:00
    vi.setSystemTime(new Date(2026, 9, 31, 23, 30, 0));
    const s = createMidnightScheduler();
    s.start();
    vi.advanceTimersByTime(30 * 60_000);
    expect(useThemeStore.getState().theme).toBe('haunted');
    s.stop();
  });

  it('works across the spring-forward night (fires at local midnight after a 23 h day)', () => {
    vi.setSystemTime(new Date(2026, 2, 8, 0, 0, 0));
    const onMidnight = vi.fn();
    const s = createMidnightScheduler({ onMidnight, onMorning: () => {} });
    s.start();
    // 05:00 is 4 h away despite the jump at 02:00 (00->05 local spans only 4 real hours).
    expect(s.nextKind).toBe('morning');
    expect(s.nextAt! - Date.now()).toBe(4 * H);
    vi.advanceTimersByTime(4 * H);
    vi.advanceTimersByTime(23 * H - 4 * H - 1);
    expect(onMidnight).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onMidnight).toHaveBeenCalledTimes(1);
    expect(new Date().getHours()).toBe(0);
    expect(new Date().getDate()).toBe(9);
    s.stop();
  });

  it('works across the fall-back night (25 h day)', () => {
    vi.setSystemTime(new Date(2026, 10, 1, 0, 0, 0));
    const onMidnight = vi.fn();
    const s = createMidnightScheduler({ onMidnight, onMorning: () => {} });
    s.start();
    expect(s.nextAt! - Date.now()).toBe(6 * H); // 00:00 -> 05:00 spans 6 real hours
    vi.advanceTimersByTime(25 * H);
    expect(onMidnight).toHaveBeenCalledTimes(1);
    expect(new Date().getDate()).toBe(2);
    expect(new Date().getHours()).toBe(0);
    s.stop();
  });

  it('ignores a midnight timer that fires late outside the haunting hours', () => {
    let now = new Date(2026, 9, 31, 23, 0, 0);
    let pending: (() => void) | null = null;
    const onMidnight = vi.fn();
    const s = createMidnightScheduler({
      now: () => now,
      setTimeout: (fn) => {
        pending = fn;
        return 1;
      },
      clearTimeout: () => {},
      onMidnight,
    });
    s.start();
    now = new Date(2026, 10, 1, 9, 0, 0); // laptop slept until 09:00
    pending!();
    expect(onMidnight).not.toHaveBeenCalled();
    expect(s.nextKind).toBe('midnight');
    s.stop();
  });

  it('re-arms instead of firing when the timer fires early', () => {
    let now = new Date(2026, 9, 31, 20, 0, 0);
    let pending: (() => void) | null = null;
    const onMidnight = vi.fn();
    const s = createMidnightScheduler({
      now: () => now,
      setTimeout: (fn) => {
        pending = fn;
        return 1;
      },
      clearTimeout: () => {},
      onMidnight,
    });
    s.start();
    now = new Date(2026, 9, 31, 22, 0, 0);
    pending!();
    expect(onMidnight).not.toHaveBeenCalled();
    expect(s.nextAt).toBe(new Date(2026, 10, 1, 0, 0, 0).getTime());
    s.stop();
  });

  it('stop() cancels the pending timer', () => {
    vi.setSystemTime(new Date(2026, 9, 31, 23, 59, 59));
    const onMidnight = vi.fn();
    const s = createMidnightScheduler({ onMidnight });
    s.start();
    s.stop();
    vi.advanceTimersByTime(5000);
    expect(onMidnight).not.toHaveBeenCalled();
    expect(s.nextAt).toBeNull();
  });
});

describe('parseHauntFlags', () => {
  it('parses demo flags', () => {
    expect(parseHauntFlags('?haunt=midnight&theme=haunted&ghosts=now&demo=unlock')).toEqual({
      hauntMidnight: true,
      themeOverride: 'haunted',
      ghostsNow: true,
      demoUnlock: true,
    });
    expect(parseHauntFlags('?theme=dark')).toEqual({
      hauntMidnight: false,
      themeOverride: null,
      ghostsNow: false,
      demoUnlock: false,
    });
  });
});
