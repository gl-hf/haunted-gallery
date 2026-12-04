/**
 * Layout constants for the Open space backdrop (single source of truth for TS and the generated GLSL).
 *
 * Panorama model (see `.kiro/steering/backdrops.md`): one panorama turn is `TURN` = 8 view-height units. Every layer
 * repeats a whole number of `tiles` per turn, so its tile width is `TURN / tiles` and a screen point x samples the
 * tile coordinate `u = x / width + tiles * pan + drift` (wraps at 1). All layers therefore move at the same speed
 * with the hall (`TURN` units per turn); depth shows through mouse parallax only. Features (planet, ghosts) live
 * once per turn at `x = wrapCentered(φ − pan) · TURN`.
 * `parallax` is the max mouse offset as a fraction of the viewport width.
 */
export const TURN = 8;

export interface LayerConfig {
  /** whole tiles per panorama turn */
  tiles: number;
  /** max mouse-parallax offset, fraction of the viewport width */
  parallax: number;
  /** slow horizontal drift, tiles per second */
  drift: number;
}

export const LAYERS = {
  /** big soft nebula clouds + far tiny dense stars (same frame so star clusters sit inside the glow) */
  back: { tiles: 3, parallax: 0.003, drift: 0.0006 },
  /** wispy front clouds + dark dust lanes */
  front: { tiles: 2, parallax: 0.006, drift: 0.0011 },
  /** mid stars (hash grid in the nebula shader) */
  mid: { tiles: 2, parallax: 0.012, drift: 0.0008 },
  /** near bright stars with diffraction sparkle (Points) */
  near: { tiles: 2, parallax: 0.02, drift: 0.0005 },
  /** faint Kiro ghosts drifting like far-away astronauts (night only), once per turn */
  ghosts: { tiles: 1, parallax: 0.015, drift: 0.0004 },
  /** the ringed planet: the landmark, exactly once per turn */
  planet: { tiles: 1, parallax: 0.025, drift: 0 },
} as const satisfies Record<string, LayerConfig>;

export function layerWidth(layer: LayerConfig): number {
  return TURN / layer.tiles;
}

/** vertical parallax as a fraction of the horizontal one (steering: at most half) */
export const PARALLAX_Y = 0.5;

export const PLANET = {
  /** panorama position φ (turns): at pan 0 the planet sits on the right, partly cut by the edge */
  u: 0.079,
  y: 0.15,
  /** sphere radius in view-height units */
  radius: 0.19,
  /** quad size in planet radii (must contain rings and halo) */
  quad: 5,
} as const;

/**
 * Baked nebula field: one tile in u (back frame for R/A, front frame for G/B; both repeat at u = 1) ×
 * y ∈ [yMin, yMax]. RGBA = back clouds, front wisps, dust lanes, cores/clusters.
 */
export const FIELD = { width: 2560, height: 960, yMin: -0.6, yMax: 0.6 } as const;
/** noise cells per view-height unit; `width(layer) * scale` must be an integer so the noise wraps */
export const BACK_NOISE_SCALE = 1.125;
export const FRONT_NOISE_SCALE = 1.5;

/** hash-grid star cells per tile (integers so the grid wraps) */
export const FAR_CELLS = 570;
export const MID_CELLS = 180;
export const NEAR_STAR_COUNT = 150;
export const NEAR_STAR_SEED = 0x5ace;
export const SHOOTING_STAR_SEED = 0x51a7;
