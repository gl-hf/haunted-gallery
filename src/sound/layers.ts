/**
 * Pure mixing policy for continuous layers (no Tone.js here, safe for the site bundle).
 *
 * A public `LayerId` can map to several internal layer instances ("keys"), one per theme
 * variant, e.g. `music` = light pad + haunted pad. The effective level of a key is
 * `themeWeight[theme] * userLevel[id]`, so `setTheme` crossfades between the sets and
 * `setLayer` scales a layer inside whichever set is active.
 */
import type { Theme } from '@/lib/theme';
import type { LayerId, SfxId } from './types';

/** `scene` carries the scene soundscapes (mountains / meadow / space); no `LayerKey` uses it. */
export type Bus = 'music' | 'ambient' | 'sfx' | 'scene';

export type LayerKey =
  | 'music:light'
  | 'music:haunted'
  | 'room'
  | 'wind:light'
  | 'wind:haunted'
  | 'drone'
  | 'line-creak:light'
  | 'line-creak:haunted';

export interface LayerSpec {
  id: LayerId;
  bus: Bus;
  /** Level of this key per theme, before the user level is applied. */
  weight: Record<Theme, number>;
}

export const LAYERS: Record<LayerKey, LayerSpec> = {
  'music:light': { id: 'music', bus: 'music', weight: { light: 1, haunted: 0 } },
  // Haunted keeps a lowered, detuned pad under the drone.
  'music:haunted': { id: 'music', bus: 'music', weight: { light: 0, haunted: 0.55 } },
  room: { id: 'room', bus: 'ambient', weight: { light: 1, haunted: 0 } },
  'wind:light': { id: 'wind', bus: 'ambient', weight: { light: 0.7, haunted: 0 } },
  'wind:haunted': { id: 'wind', bus: 'ambient', weight: { light: 0, haunted: 1 } },
  drone: { id: 'drone', bus: 'ambient', weight: { light: 0, haunted: 1 } },
  // Interaction-driven (drag speed); one voicing per theme, haunted is lower and louder.
  'line-creak:light': { id: 'line-creak', bus: 'sfx', weight: { light: 1, haunted: 0 } },
  'line-creak:haunted': { id: 'line-creak', bus: 'sfx', weight: { light: 0, haunted: 1 } },
};

export const LAYER_KEYS = Object.keys(LAYERS) as LayerKey[];

/** Default user levels: ambient beds on, interaction layers silent. */
export function defaultLayerLevels(): Record<LayerId, number> {
  return { music: 1, room: 1, wind: 1, drone: 1, 'line-creak': 0 };
}

export function clamp01(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

/**
 * While a scene soundscape plays, its bed replaces the room tone and the generic wind (lowered, not cut), and the
 * haunted drone keeps playing underneath, quieter. Music and interaction layers are untouched.
 */
export const SCENE_ACTIVE_SCALE: Partial<Record<LayerKey, number>> = {
  room: 0.2,
  'wind:light': 0.25,
  'wind:haunted': 0.35,
  drone: 0.55,
};

/** Target level (0..1) of every layer key for a theme and the user levels (`sceneActive`: a scene soundscape plays). */
export function layerTargets(
  theme: Theme,
  levels: Record<LayerId, number>,
  sceneActive = false,
): Record<LayerKey, number> {
  const out = {} as Record<LayerKey, number>;
  for (const key of LAYER_KEYS) {
    const spec = LAYERS[key];
    const scale = sceneActive ? (SCENE_ACTIVE_SCALE[key] ?? 1) : 1;
    out[key] = clamp01(spec.weight[theme] * clamp01(levels[spec.id]) * scale);
  }
  return out;
}

/** Keys that are audible for a theme at default levels. */
export function themeSet(theme: Theme): LayerKey[] {
  const t = layerTargets(theme, defaultLayerLevels());
  return LAYER_KEYS.filter((k) => t[k] > 0);
}

/** Ramp times (seconds). */
export const THEME_CROSSFADE_S = 2;
export const LAYER_RAMP_S: Record<LayerId, number> = {
  music: 0.4,
  room: 0.4,
  wind: 0.4,
  drone: 0.4,
  'line-creak': 0.12,
};

/** Minimum gap between two plays of the same effect (ms). Prevents machine-gun hovers. */
export const SFX_MIN_INTERVAL_MS: Record<SfxId, number> = {
  'ui-short': 60,
  'ui-long': 120,
  click: 80,
  enter: 250,
  leave: 250,
  text: 45,
  logo: 400,
  creak: 400, // steering: hover creak at most once per 400 ms
  whisper: 900,
  giggle: 600,
  catch: 300,
  unlock: 1500,
};

/** Per-id rate limiter with an injectable clock. */
export class RateLimiter<K extends string> {
  private readonly last = new Map<K, number>();

  constructor(
    private readonly limits: Record<K, number>,
    private readonly now: () => number,
  ) {}

  /** true (and records the time) if `id` may fire now. */
  allow(id: K): boolean {
    const t = this.now();
    const prev = this.last.get(id);
    if (prev !== undefined && t - prev < this.limits[id]) return false;
    this.last.set(id, t);
    return true;
  }

  reset(): void {
    this.last.clear();
  }
}
