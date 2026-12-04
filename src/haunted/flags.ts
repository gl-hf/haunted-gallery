import type { Theme } from '@/lib/theme';

/**
 * URL demo/test flags for haunted mode. None of them persist anything.
 *
 * - `?haunt=midnight`  simulated midnight ≈ 3 s after entering (clock HUD 23:59:57 → 00:00:00, flicker, haunted).
 * - `?theme=haunted|light` per-load theme override (applied by themeBootScript); disables the midnight timer.
 * - `?ghosts=now`      ghosts peek immediately and stay until caught (no timeout, no fleeing). For e2e tests.
 * - `?demo=unlock`     marks all 7 ghosts as caught (for recording the demo video). It is an easter egg, not a secret.
 */
export interface HauntFlags {
  hauntMidnight: boolean;
  themeOverride: Theme | null;
  ghostsNow: boolean;
  demoUnlock: boolean;
}

export function parseHauntFlags(search: string | URLSearchParams): HauntFlags {
  const q = typeof search === 'string' ? new URLSearchParams(search) : search;
  const theme = q.get('theme');
  return {
    hauntMidnight: q.get('haunt') === 'midnight',
    themeOverride: theme === 'haunted' || theme === 'light' ? theme : null,
    ghostsNow: q.get('ghosts') === 'now',
    demoUnlock: q.get('demo') === 'unlock',
  };
}

/** Flags of the current page (empty on the server). */
export function currentHauntFlags(): HauntFlags {
  return parseHauntFlags(typeof window === 'undefined' ? '' : window.location.search);
}
