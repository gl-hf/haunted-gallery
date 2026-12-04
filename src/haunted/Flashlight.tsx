'use client';
/**
 * DOM flashlight for pages without a 3D scene (requirement 3.2–3.6): a fixed, pointer-transparent mask that is
 * clear around the cursor (or the keyboard focus) and dark elsewhere. Driven by the shared frame loop through
 * CSS variables; no React re-render per move. Touch: follows the last touch point, radius ×1.5.
 * Reduced motion: no radius flicker.
 */
import { useEffect, useRef } from 'react';
import { useReducedMotion } from '@/lib/motion';
import { FLASHLIGHT_RADIUS_PX, FLASHLIGHT_TOUCH_SCALE, flickerNoise, smoothFactor } from './flashlightMath';
import { onFrame } from './frameLoop';
import { isCoarsePointer, pointerState } from './pointer';
import s from './haunted.module.css';

export function Flashlight() {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const coarseDevice = isCoarsePointer();
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let lastX = -1;
    let lastY = -1;
    let lastR = -1;
    return onFrame((now, dt) => {
      const tx = pointerState.has ? pointerState.x : window.innerWidth / 2;
      const ty = pointerState.has ? pointerState.y : window.innerHeight / 2;
      const k = smoothFactor(dt, 80);
      x += (tx - x) * k;
      y += (ty - y) * k;
      const wide = coarseDevice || pointerState.coarse ? FLASHLIGHT_TOUCH_SCALE : 1;
      const r = FLASHLIGHT_RADIUS_PX * wide * (reduced ? 1 : 0.94 + 0.06 * flickerNoise(now / 1000));
      if (Math.abs(x - lastX) > 0.2 || Math.abs(y - lastY) > 0.2) {
        el.style.setProperty('--fx', `${x.toFixed(1)}px`);
        el.style.setProperty('--fy', `${y.toFixed(1)}px`);
        lastX = x;
        lastY = y;
      }
      if (Math.abs(r - lastR) > 0.3) {
        el.style.setProperty('--fr', `${r.toFixed(1)}px`);
        lastR = r;
      }
    });
  }, [reduced]);

  return <div ref={ref} className={s.flashlight} aria-hidden="true" data-testid="haunt-flashlight" />;
}
