'use client';
import { useEffect, useState } from 'react';
import { hasSceneMounted } from './flashlightMath';

/**
 * Whether a 3D scene is mounted (`<html data-canvas="on">` or `[data-testid="scene-root"]`).
 * Re-checks on route change, when <html data-canvas> changes, and a few times after navigation
 * because scenes mount asynchronously (dynamic import).
 */
export function useHasScene(pathname: string): boolean {
  const [has, setHas] = useState(() => hasSceneMounted());
  useEffect(() => {
    const check = () => setHas(hasSceneMounted());
    const timers = [0, 300, 1000, 2500, 5000].map((ms) => setTimeout(check, ms));
    const mo = new MutationObserver(check);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-canvas'] });
    return () => {
      timers.forEach(clearTimeout);
      mo.disconnect();
    };
  }, [pathname]);
  return has;
}

/** True once `value` has stayed true for `ms` (resets when it turns false). */
export function useSettled(value: boolean, ms: number): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!value) {
      const t = setTimeout(() => setSettled(false), 0);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return value && settled;
}
