'use client';
/**
 * Theme-aware colours for 3D code, read from the CSS tokens in `src/styles/tokens.css`.
 *
 * ```ts
 * const c = useSceneColors();          // re-reads when the theme store changes
 * <meshBasicMaterial color={c.hallWall} />
 * <lineBasicMaterial color={c.lattice} opacity={c.opacity.lattice} transparent />
 * ```
 *
 * - `sceneColors()` reads `getComputedStyle(document.documentElement)` once per call and returns
 *   `THREE.Color`s (converted to the renderer's working colour space by three's ColorManagement)
 *   plus `opacity[key]` (alpha of `rgba()` tokens, 1 otherwise).
 * - Every call returns fresh Color objects, so callers may mutate them.
 * - Server / missing token → neutral mid grey, opacity 1 (never throws).
 * - `parseCssColor()` is the pure parser (hex, rgb(), rgba(), named colours via three).
 */
import { useMemo } from 'react';
import { Color } from 'three';
import { useThemeStore } from '@/stores/theme';
import { useBackdropStore } from '@/stores/backdrop';

export const SCENE_COLOR_TOKENS = {
  bg: '--bg',
  fg: '--fg',
  muted: '--muted',
  placard: '--placard',
  hallWall: '--hall-wall',
  hallCeiling: '--hall-ceiling',
  hallFloor: '--hall-floor',
  hallFog: '--hall-fog',
  rope: '--rope',
  clip: '--clip',
  revealLine: '--reveal-line',
  lattice: '--lattice',
  sceneTint: '--scene-tint',
} as const;

export type SceneColorKey = keyof typeof SCENE_COLOR_TOKENS;

/** Share of `--scene-tint` mixed into the hall wall (mirrors `--hall-wall-tinted` in tokens.css). */
export const WALL_TINT = 0.15;

export type SceneColors = { [K in SceneColorKey]: Color } & {
  /** `--hall-wall` mixed 85 % with `--scene-tint` 15 % (computed in JS; color-mix() is not readable reliably). */
  hallWallTinted: Color;
  /** Alpha of each token (rgba tokens such as `--lattice`), 1 for opaque colours. */
  opacity: Record<SceneColorKey, number>;
};

export interface ParsedColor {
  color: Color;
  alpha: number;
}

const RGBA_RE = /^rgba?\(\s*([^)]+)\)$/i;

/** Parses a computed CSS colour. Returns null for empty/unknown values. */
export function parseCssColor(raw: string): ParsedColor | null {
  const value = raw.trim();
  if (!value) return null;
  const m = RGBA_RE.exec(value);
  if (m) {
    // Supports "r, g, b[, a]" and the modern "r g b [/ a]" syntax.
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const channel = (p: string) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p));
    const [r, g, b] = parts.slice(0, 3).map(channel);
    if (![r, g, b].every(Number.isFinite)) return null;
    let alpha = 1;
    if (parts[3] !== undefined) {
      const a = parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
      alpha = Number.isFinite(a) ? Math.min(1, Math.max(0, a)) : 1;
    }
    const color = new Color().setRGB(clamp255(r) / 255, clamp255(g) / 255, clamp255(b) / 255, 'srgb');
    return { color, alpha };
  }
  const hex = HEX_RE.exec(value);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = [...h].map((ch) => ch + ch).join('');
    const alpha = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { color: new Color().setStyle(`#${h.slice(0, 6)}`), alpha };
  }
  const named = (Color.NAMES as Record<string, number>)[value.toLowerCase()];
  return named === undefined ? null : { color: new Color().setHex(named), alpha: 1 };
}

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function clamp255(v: number) {
  return Math.min(255, Math.max(0, v));
}

function fallbackColor(): ParsedColor {
  return { color: new Color(0.5, 0.5, 0.5), alpha: 1 };
}

/** Reads all 3D tokens from the current `<html data-theme>`. */
export function sceneColors(root?: Element): SceneColors {
  const el = root ?? (typeof document === 'undefined' ? null : document.documentElement);
  const style = el && typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
  const out = { opacity: {} } as SceneColors;
  for (const key of Object.keys(SCENE_COLOR_TOKENS) as SceneColorKey[]) {
    const parsed = (style && parseCssColor(style.getPropertyValue(SCENE_COLOR_TOKENS[key]))) || fallbackColor();
    out[key] = parsed.color;
    out.opacity[key] = parsed.alpha;
  }
  out.hallWallTinted = out.hallWall.clone().lerp(out.sceneTint, WALL_TINT);
  return out;
}

/** true while the haunted theme is active (theme store selector). Re-exported by SceneCanvas. */
export function useIsHaunted(): boolean {
  return useThemeStore((st) => st.theme === 'haunted');
}

/** `sceneColors()` memoised per theme; components re-render with fresh colours when the theme flips. */
export function useSceneColors(): SceneColors {
  const theme = useThemeStore((st) => st.theme);
  const scene = useBackdropStore((st) => st.scene);
  // `theme` / `scene` are the cache keys: both stores write <html data-theme|data-scene> before notifying subscribers.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => sceneColors(), [theme, scene]);
}
