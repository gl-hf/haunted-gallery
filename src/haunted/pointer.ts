'use client';
/**
 * Shared pointer position for DOM haunted effects, in viewport px. Mutated by one passive listener;
 * frame callbacks read it (no React state per move).
 */
export interface PointerSnapshot {
  x: number;
  y: number;
  /** a real pointer position has been seen */
  has: boolean;
  /** last input came from touch / pen without hover */
  coarse: boolean;
  /** position follows keyboard focus (last input was the keyboard) */
  focus: boolean;
}

export const pointerState: PointerSnapshot = { x: 0, y: 0, has: false, coarse: false, focus: false };

let refs = 0;
let cleanup: (() => void) | null = null;

function onMove(e: PointerEvent) {
  pointerState.x = e.clientX;
  pointerState.y = e.clientY;
  pointerState.has = true;
  pointerState.coarse = e.pointerType === 'touch';
  pointerState.focus = false;
}

function onFocusIn(e: FocusEvent) {
  const el = e.target;
  if (!(el instanceof HTMLElement) || el === document.body) return;
  // Only follow focus for keyboard navigation (pointer clicks also focus).
  try {
    if (!el.matches(':focus-visible')) return;
  } catch {
    return; // selector unsupported
  }
  const r = el.getBoundingClientRect();
  pointerState.x = r.left + r.width / 2;
  pointerState.y = r.top + r.height / 2;
  pointerState.has = true;
  pointerState.focus = true;
}

/** Ref-counted install of the window listeners. Returns the release function. */
export function retainPointerTracker(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (refs++ === 0) {
    if (!pointerState.has) {
      pointerState.x = window.innerWidth / 2;
      pointerState.y = window.innerHeight / 2;
    }
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    window.addEventListener('focusin', onFocusIn);
    cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      window.removeEventListener('focusin', onFocusIn);
    };
  }
  return () => {
    if (--refs === 0) {
      cleanup?.();
      cleanup = null;
    }
  };
}

/** True when the primary input cannot hover (touch screens). */
export function isCoarsePointer(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(hover: none), (pointer: coarse)').matches;
}
