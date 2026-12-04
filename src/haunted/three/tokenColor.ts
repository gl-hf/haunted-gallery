'use client';
import { Color } from 'three';
import { parseCssColor } from '@/scene/shell/sceneColors';

/** Reads a colour token from <html> for 3D use (fallback: white). */
export function tokenColor(name: string): Color {
  if (typeof document === 'undefined') return new Color(1, 1, 1);
  const parsed = parseCssColor(getComputedStyle(document.documentElement).getPropertyValue(name));
  return parsed ? parsed.color : new Color(1, 1, 1);
}
