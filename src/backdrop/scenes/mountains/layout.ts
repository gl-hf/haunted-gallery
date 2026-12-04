/**
 * Single source of truth for the mountains backdrop geometry, shared by the art generator
 * (`scripts/backdrops/mountains.ts`) and the scene (`src/backdrop/scenes/mountains.ts`).
 *
 * Units are backdrop screen units: the viewport is 1 unit tall, y ∈ [-0.5, 0.5], x ∈ [-aspect/2, aspect/2].
 *
 * Panorama (spec scene-backdrops, design "Panorama, pan and features"): one turn (`frame.pan` 0 → 1) is `TURN = 8`
 * units and every layer scrolls at the same screen speed (locked to the hall walls). A tiled layer repeats `repeats`
 * whole tiles per turn, so its tile is `TURN / repeats` wide and the offset wraps exactly. The waterfall cliff is a
 * feature: one quad at panorama phase `phase`, so the waterfall exists once per turn. Depth shows through mouse parallax.
 */

/** Width of one panorama turn in screen units. */
export const TURN = 8;

export type MountainLayerId = 'sky' | 'far' | 'midfar' | 'cliff' | 'hills' | 'near';

export interface MountainLayerSpec {
  id: MountainLayerId;
  /** whole tiles per panorama turn; 0 = feature (one quad per turn) */
  repeats: number;
  /** width of the texture rect in screen units (tile width for tiled layers) */
  width: number;
  /** bottom of the texture rect (screen y at zero parallax) */
  y0: number;
  /** height of the texture rect in screen units */
  height: number;
  /** horizontal mouse parallax as a fraction of the viewport width at |parallax.x| = 1 */
  parallax: number;
  /** texture size in px */
  texture: readonly [number, number];
}

const tiled = (id: MountainLayerId, repeats: number, y0: number, height: number, parallax: number, texture: [number, number]): MountainLayerSpec => ({
  id,
  repeats,
  width: TURN / repeats,
  y0,
  height,
  parallax,
  texture,
});

/** Back to front. Tile widths stay within ±10 % of each texture's natural width. */
export const LAYERS: readonly MountainLayerSpec[] = [
  tiled('sky', 3, -0.56, 1.12, 0.003, [1024, 430]),
  tiled('far', 3, -0.2, 0.52, 0.006, [1680, 328]),
  tiled('midfar', 3, -0.3, 0.46, 0.01, [2048, 353]),
  { id: 'cliff', repeats: 0, width: 2.4, y0: -0.5, height: 0.96, parallax: 0.015, texture: [2560, 1024] },
  tiled('hills', 3, -0.56, 0.48, 0.019, [2560, 461]),
  tiled('near', 3, -0.55, 1.066, 0.025, [2560, 1024]),
];

/** Vertical parallax is half the horizontal amplitude (in screen units, per unit of `parallax.y`). */
export const PARALLAX_Y_RATIO = 0.5;

export function layer(id: MountainLayerId): MountainLayerSpec {
  const l = LAYERS.find((x) => x.id === id);
  if (!l) throw new Error(`unknown layer ${id}`);
  return l;
}

/**
 * Silhouette of the waterfall massif before noise and the notch (feature x, screen y). The generator paints it; the
 * scene builds a tight hull mesh from it so no fragments are shaded above the massif.
 */
const CLIFF_X_SCALE = 0.86;
export const CLIFF_PROFILE: readonly (readonly [number, number])[] = ([
  [-1.25, -0.72],
  [-1.04, -0.5],
  [-0.9, -0.3],
  [-0.78, -0.1],
  [-0.68, 0.03],
  [-0.6, 0.085],
  [-0.52, 0.115],
  [-0.44, 0.19],
  [-0.36, 0.3],
  [-0.28, 0.395],
  [-0.22, 0.425],
  [-0.17, 0.4],
  [-0.12, 0.35],
  [-0.07, 0.318],
  [-0.03, 0.302],
  [0.03, 0.295],
  [0.08, 0.31],
  [0.14, 0.345],
  [0.2, 0.352],
  [0.26, 0.32],
  [0.32, 0.25],
  [0.39, 0.2],
  [0.46, 0.165],
  [0.54, 0.1],
  [0.64, 0.0],
  [0.76, -0.16],
  [0.92, -0.4],
  [1.25, -0.72],
] as const).map(([x, y]) => [Math.abs(x) < 0.1 ? x : x * CLIFF_X_SCALE, y] as const);

/** Catmull-Rom through CLIFF_PROFILE-style points (sorted by x). */
export function profileY(pts: readonly (readonly [number, number])[], x: number): number {
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1][0] < x) i++;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[i + 1];
  const p3 = pts[Math.min(pts.length - 1, i + 2)];
  const t = Math.min(1, Math.max(0, (x - p1[0]) / (p2[0] - p1[0])));
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
}

/** Lowest screen y of the cliff that can ever show above the hills (the cliff mesh is cut here). */
export const CLIFF_CUT_Y = -0.4;

/**
 * Tall framing pines of the near layer, in tile-centred x (tile centre at x = 0 when pan = 0). The scene draws the
 * near layer above `NEAR_GROUND_TOP` only inside these column groups, so the tall trees cost no full-screen pass.
 */
export const NEAR_TALL_PINES = [
  { x: -0.84, h: 1.05, w: 0.27 },
  { x: -0.7, h: 0.5, w: 0.15 },
  { x: 0.92, h: 1.12, w: 0.29 },
  { x: 0.78, h: 0.42, w: 0.13 },
  { x: 1.05, h: 0.6, w: 0.17 },
] as const;
/**
 * Column groups (tile-centred x) that contain every near-layer pixel above NEAR_GROUND_TOP: [x0, x1] up to
 * NEAR_SECTION_Y, then the narrower crown [ux0, ux1] up to the top of the screen.
 */
export const NEAR_TALL_GROUPS: readonly { x0: number; x1: number; ux0: number; ux1: number }[] = [
  { x0: -1.02, x1: -0.6, ux0: -0.98, ux1: -0.65 },
  { x0: 0.68, x1: 1.18, ux0: 0.76, ux1: 1.12 },
];
export const NEAR_GROUND_TOP = -0.27;
export const NEAR_SECTION_Y = 0.0;
/** Ground line of the near layer stays within this band (screen y at zero parallax). */
export const NEAR_GROUND_BAND = [-0.47, -0.39] as const;

/** Panorama phase of the waterfall cliff: in view (centred) at pan = 0. */
export const CLIFF_PHASE = 0;

/**
 * The waterfall, in cliff-feature coordinates: x relative to the feature centre, y = screen y at zero parallax.
 * The generator paints the falls, plunge pool and mask from these numbers; the shader animates water there.
 */
export const FALLS = {
  x: 0,
  /** top of the free fall (the lip of the notch) */
  lipY: 0.205,
  /** where the falling water meets the plunge pool */
  poolY: -0.165,
  /** half width of the falling sheet at the lip and at the pool */
  topHalfWidth: 0.024,
  bottomHalfWidth: 0.046,
  pool: { halfWidth: 0.125, halfHeight: 0.017 },
  /** mask rect (feature coords) and its resolution (≈ 640 px per unit) */
  mask: { x0: -0.17, x1: 0.17, y0: -0.215, y1: 0.235, width: 216, height: 288 },
} as const;

/** Half width of the falling sheet at screen height y (feature coords), shared by the art and the mask. */
export function fallHalfWidth(y: number): number {
  const f = Math.min(1, Math.max(0, (FALLS.lipY - y) / (FALLS.lipY - FALLS.poolY)));
  const base = FALLS.topHalfWidth + (FALLS.bottomHalfWidth - FALLS.topHalfWidth) * f ** 0.85;
  // the sheet bulges slightly where it strikes a ledge a third of the way down
  return base * (1 + 0.12 * Math.exp(-(((f - 0.36) / 0.08) ** 2)));
}
