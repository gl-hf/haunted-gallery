'use client';
/**
 * CONTRACT: returns true for ~120 ms at random 4–12 s intervals while `enabled`; deterministic jitter from `seed`.
 *
 * Also requires the haunted theme (no timers run in light theme, requirement 10.4). Pass the blink image as
 * `preloadUrl` to preload it first (requirement 7.3): blinking starts only after it loaded and never happens if it
 * fails, so the swap never shows a blank frame.
 */
import { useEffect, useState } from 'react';
import { useThemeStore } from '@/stores/theme';
import { BLINK_MS, createBlinkSequence } from './blink';

export function useBlink(enabled: boolean, seed: string, preloadUrl?: string | null): boolean {
  const haunted = useThemeStore((s) => s.theme === 'haunted');
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const [blink, setBlink] = useState(false);

  const wantsPreload = Boolean(preloadUrl) && enabled && haunted;
  useEffect(() => {
    if (!wantsPreload || !preloadUrl) return;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (alive) setLoadedUrl(preloadUrl);
    };
    img.src = preloadUrl;
    return () => {
      alive = false;
    };
  }, [wantsPreload, preloadUrl]);

  const ready = !preloadUrl || loadedUrl === preloadUrl;
  const active = enabled && haunted && ready;

  useEffect(() => {
    if (!active) return;
    const nextInterval = createBlinkSequence(seed);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(() => {
        if (document.hidden) return schedule();
        setBlink(true);
        timer = setTimeout(() => {
          setBlink(false);
          schedule();
        }, BLINK_MS);
      }, nextInterval());
    };
    schedule();
    return () => {
      clearTimeout(timer);
      setBlink(false);
    };
  }, [active, seed]);

  return active && blink;
}
