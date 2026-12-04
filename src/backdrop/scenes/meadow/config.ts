/**
 * Meadow scene geometry, shared by the scene (`../meadow.ts`) and the art generator (`scripts/backdrops/meadow.ts`)
 * so that texture sizes and their placement in the scene always match.
 *
 * Scene units: the viewport is 1 unit tall (y ∈ [−0.5, 0.5]) and `aspect` units wide.
 * One panorama turn (`frame.pan` 0 → 1) is `TURN` units. Every layer scrolls at the same pan speed (locked to the hall
 * walls) and tiles every `TURN / tilesPerTurn` units, a whole number of tiles per turn, so the wrap from pan 1 back to 0
 * is seamless. Depth shows through mouse parallax only (nearer layers move more).
 * Features (the hill with the lone tree, the flock's home, sun, moon) exist once per turn at a phase φ (turns).
 */

export const TURN = 8;

export type MeadowLayerId = 'far' | 'mid' | 'meadow' | 'bank';

export interface LayerSpec {
  id: MeadowLayerId;
  /** texture file name under /backdrops/meadow/ (no extension) */
  file: string;
  /** bottom / top of the band in scene units */
  y0: number;
  y1: number;
  /** lowest visible y: below it nearer layers always cover this one, so the quad stops there (fill rate) */
  yb: number;
  /** whole tiles per panorama turn */
  tilesPerTurn: number;
  /** mouse parallax, as a fraction of the viewport width (x) and height (y, ≤ half of x) */
  parallaxX: number;
  parallaxY: number;
  /** 0 = far … 1 = near, used for the night haze */
  depth: number;
  /** wind sway amplitude in scene units at the band's top edge (0 = no wind) */
  wind: number;
  /** texture width in px (height follows from the band's aspect) */
  texWidth: number;
}

export const SKY = {
  day: 'sky-day',
  night: 'sky-night',
  /** the sky texture maps to y ∈ [y0, y1] (taller than the viewport so parallax never shows an edge) */
  y0: -0.56,
  y1: 0.56,
  tilesPerTurn: 4,
  parallaxX: 0.003,
  parallaxY: 0.0015,
  texWidth: 1024,
  texHeight: 512,
  /** cumulus band, sampled in the sky shader with a slow drift */
  clouds: { file: 'clouds', y0: 0.0, y1: 0.5, tilesPerTurn: 2, texWidth: 2048, texHeight: 256 },
  /** sun (day) and moon (night): phase in turns, scene y, radius */
  sun: { phase: 0.5 / 8, y: 0.27, r: 0.04 },
  moon: { phase: 1 - 0.55 / 8, y: 0.3, r: 0.035 },
} as const;

export const LAYERS: readonly LayerSpec[] = [
  { id: 'far', file: 'hills-far', yb: -0.085, y0: -0.18, y1: 0.16, tilesPerTurn: 3, parallaxX: 0.006, parallaxY: 0.003, depth: 0, wind: 0, texWidth: 2560 },
  { id: 'mid', file: 'hills-mid', yb: -0.175, y0: -0.24, y1: 0.14, tilesPerTurn: 3, parallaxX: 0.012, parallaxY: 0.006, depth: 0.35, wind: 0, texWidth: 2560 },
  { id: 'meadow', file: 'meadow', yb: -0.47, y0: -0.62, y1: -0.06, tilesPerTurn: 3, parallaxX: 0.018, parallaxY: 0.009, depth: 0.7, wind: 0.004, texWidth: 2560 },
  { id: 'bank', file: 'bank', yb: -0.62, y0: -0.62, y1: -0.24, tilesPerTurn: 4, parallaxX: 0.025, parallaxY: 0.0125, depth: 1, wind: 0.008, texWidth: 2560 },
];

/**
 * The feature: one hill with the lone tree, a tiny farmhouse and a stone wall, once per turn, between the mid hills and
 * the meadow (its foot hides behind the meadow's top edge).
 */
export const FEATURE = {
  file: 'feature-hill',
  /** centre phase in turns; x = wrapSigned(phase − pan) · TURN */
  phase: 0.12 / 8,
  width: 1.9,
  y0: -0.22,
  y1: 0.15,
  parallaxX: 0.015,
  parallaxY: 0.0075,
  depth: 0.5,
  texWidth: 2048,
} as const;

export const layerById = (id: MeadowLayerId): LayerSpec => LAYERS.find((l) => l.id === id) as LayerSpec;

/** width of one texture tile in scene units */
export const tileWidth = (l: { tilesPerTurn: number }): number => TURN / l.tilesPerTurn;

/** texture height in px so one texel is square in scene units */
export const texHeight = (l: LayerSpec): number => Math.round((l.texWidth * (l.y1 - l.y0)) / tileWidth(l));

export const featureTexHeight = (): number => Math.round((FEATURE.texWidth * (FEATURE.y1 - FEATURE.y0)) / FEATURE.width);

/**
 * Sheep atlas: 4 × 3 cells of 256 px; frames 0–5 walk, 6–7 graze (chewing), 8 idle, 9 startled, 10 resting (lying).
 */
export const ATLAS = {
  file: 'sheep-atlas',
  cols: 4,
  rows: 3,
  cell: 256,
  /** feet line, as a fraction of the cell height from the bottom */
  feet: 0.2,
} as const;

export const FRAME = {
  walk0: 0,
  walkCount: 6,
  graze0: 6,
  grazeCount: 2,
  idle: 8,
  startled: 9,
  rest: 10,
} as const;

/**
 * Sheep live on the meadow layer in panorama space: x wraps every TURN units, they stay near their home (in view at
 * pan 0) and the feet y stays inside the ground band (scene units, before parallax).
 */
export const FLOCK = {
  count: 8,
  period: TURN,
  home: 0,
  homeRange: 1.05,
  yMin: -0.385,
  yMax: -0.185,
  /** sprite cell side in scene units at the near (yMin) and far (yMax) edge of the band */
  sizeNear: 0.17,
  sizeFar: 0.095,
} as const;

/** Night decorations */
export const NIGHT = {
  fireflies: 48,
  /** ghosts over the far hills: phase (turns), scene y, size */
  ghosts: [
    { phase: -0.42 / 8, y: 0.12, size: 0.07 },
    { phase: 0.78 / 8, y: 0.17, size: 0.05 },
    { phase: 0.5, y: 0.14, size: 0.065 },
  ],
} as const;
