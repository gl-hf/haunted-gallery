'use client';
/**
 * The single requestAnimationFrame loop shared by all DOM haunted effects (requirement 10.3).
 * It runs only while at least one callback is registered and the document is visible.
 * Callbacks must not allocate; they write styles / CSS variables directly.
 */
export type FrameCallback = (now: number, dtMs: number) => void;

const callbacks = new Set<FrameCallback>();
let raf = 0;
let last = 0;
let visibilityBound = false;

function tick(now: number) {
  raf = 0;
  const dt = last ? Math.min(now - last, 50) : 16;
  last = now;
  for (const cb of callbacks) cb(now, dt);
  schedule();
}

function schedule() {
  if (raf || callbacks.size === 0 || typeof document === 'undefined' || document.hidden) return;
  raf = requestAnimationFrame(tick);
}

function onVisibility() {
  if (document.hidden) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  } else {
    last = 0;
    schedule();
  }
}

/** Registers a frame callback; returns its unsubscribe. */
export function onFrame(cb: FrameCallback): () => void {
  if (!visibilityBound && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
    visibilityBound = true;
  }
  callbacks.add(cb);
  schedule();
  return () => {
    callbacks.delete(cb);
    if (callbacks.size === 0) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    }
  };
}
