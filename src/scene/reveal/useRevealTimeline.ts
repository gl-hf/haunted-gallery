'use client';
/**
 * useRevealTimeline — frame-driven reveal progress for use inside a `<Canvas>`.
 *
 * ```tsx
 * const progress = useRevealTimeline({ key: series.id, delay: index * 0.15 });
 * useFrame(() => { material.uReveal = progress.current; });
 * ```
 *
 * - Returns a stable ref whose `.current` goes 0 → 1 linearly over `duration` seconds after `delay`
 *   (the easing lives in `revealPhases`). No React state is touched per frame.
 * - Jumps to 1 when `enabled` is false or the user prefers reduced motion.
 * - Restarts from 0 whenever `key` (or duration/delay/enabled) changes.
 * - Holds a `'reveal'` frame-loop slot while running, so SceneCanvas renders continuously and
 *   mounts its bloom pass; released when progress reaches 1.
 * - Frame deltas are clamped to 1/20 s, so a hidden tab or a demand-mode pause never skips the reveal.
 *
 * Read phases with `revealPhases(progress.current)` from `./timeline`.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useReducedMotion } from '@/lib/motion';
import { useFrameloopStore } from '@/scene/shell/frameloop';
import { REVEAL_DEFAULT_DURATION, clampDelta, revealProgressAt } from './timeline';

export interface RevealTimelineOptions {
  /** Seconds, default 2.6. */
  duration?: number;
  /** Seconds before the reveal starts, default 0. */
  delay?: number;
  /** false → progress is 1 immediately. Default true. */
  enabled?: boolean;
  /** Changing it restarts the reveal (e.g. the active series id). */
  key?: string | number;
}

export function useRevealTimeline({ duration = REVEAL_DEFAULT_DURATION, delay = 0, enabled = true, key }: RevealTimelineOptions = {}): RefObject<number> {
  const reduced = useReducedMotion();
  const instant = reduced || !enabled;
  const progress = useRef<number>(instant ? 1 : 0);
  const elapsed = useRef(0);
  const release = useRef<(() => void) | null>(null);
  const invalidate = useThree((st) => st.invalidate);

  useEffect(() => {
    elapsed.current = 0;
    if (instant) {
      progress.current = 1;
      invalidate();
      return;
    }
    progress.current = 0;
    const rel = useFrameloopStore.getState().hold('reveal');
    release.current = rel;
    invalidate();
    return () => {
      release.current = null;
      rel();
    };
  }, [key, instant, duration, delay, invalidate]);

  useFrame((_, delta) => {
    if (!release.current) return;
    elapsed.current += clampDelta(delta);
    const p = revealProgressAt(elapsed.current, duration, delay);
    progress.current = p;
    if (p >= 1) {
      const rel = release.current;
      release.current = null;
      // Store updates must not happen synchronously inside the frame loop.
      queueMicrotask(rel);
    }
  });

  return progress;
}
