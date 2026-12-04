'use client';
/**
 * Frame-loop demand tracking for `<SceneCanvas frameloop="auto">` (the default).
 *
 * SceneCanvas renders continuously (`'always'`) only while something holds an "animating" slot,
 * and drops to `'demand'` otherwise (`'never'` while the tab is hidden or the canvas off-screen).
 * In demand mode R3F renders only after `invalidate()`; so a scene either
 *  - holds a slot while it moves: `useAnimating(isDragging || isFlying)`, or
 *  - calls `invalidate()` (from `useThree`) on input and from `useFrame` while springs settle.
 *
 * `useRevealTimeline` holds a `'reveal'` slot while a reveal plays; SceneCanvas only mounts its
 * bloom pass while at least one reveal is running (bloom is removed afterwards).
 *
 * Never call `hold()` / releases per frame. Releasing from inside `useFrame` must be deferred
 * (`queueMicrotask`), as `useRevealTimeline` does.
 */
import { useEffect } from 'react';
import { create } from 'zustand';

export type HoldKind = 'animating' | 'reveal';

interface FrameloopState {
  /** Outstanding "needs continuous frames" holds (reveal holds count here too). */
  animating: number;
  /** Outstanding reveal holds (bloom is mounted while > 0). */
  revealing: number;
  /** Takes a slot; returns an idempotent release function. */
  hold: (kind?: HoldKind) => () => void;
}

export const useFrameloopStore = create<FrameloopState>((set) => ({
  animating: 0,
  revealing: 0,
  hold: (kind = 'animating') => {
    const reveal = kind === 'reveal';
    set((st) => ({ animating: st.animating + 1, revealing: st.revealing + (reveal ? 1 : 0) }));
    let released = false;
    return () => {
      if (released) return;
      released = true;
      set((st) => ({
        animating: Math.max(0, st.animating - 1),
        revealing: Math.max(0, st.revealing - (reveal ? 1 : 0)),
      }));
    };
  },
}));

/** Keeps the canvas on `'always'` while `active` is true (and the component is mounted). */
export function useAnimating(active: boolean, kind: HoldKind = 'animating'): void {
  useEffect(() => (active ? useFrameloopStore.getState().hold(kind) : undefined), [active, kind]);
}

export type ResolvedFrameloop = 'always' | 'demand' | 'never';

/** Pure decision used by SceneCanvas. */
export function resolveFrameloop(opts: { mode: 'auto' | 'always'; hidden: boolean; visible: boolean; animating: number }): ResolvedFrameloop {
  if (opts.hidden || !opts.visible) return 'never';
  if (opts.mode === 'always' || opts.animating > 0) return 'always';
  return 'demand';
}
