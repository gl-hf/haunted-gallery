/**
 * Pure layout for the clothesline scene: world scale, camera, print sizes and positions, tilts,
 * reveal stagger and ghost hiding spots. Reference layout at 1440×900 (canvas 1440×834 below
 * the 66px header): rope from (0, 188) to (1440, 188) page px sagging ~68px, clips every ~423px,
 * prints ~280×380 / ~388×282.
 *
 * World scale: 1 unit = 200 reference px, and the camera always sees `VIEW_H` units vertically,
 * so the composition scales with the canvas height.
 */
import type { GhostSpot } from '@/haunted/contracts';
import { catenaryYWithParam, clamp } from './physics';

/** World units per reference CSS pixel. */
export const PX = 1 / 200;
/** Visible world height at z = 0 (the reference canvas is 834px tall). */
export const VIEW_H = 834 * PX;
export const HALF_H = VIEW_H / 2;
/** Small field of view: the line reads almost flat, with a hint of perspective at the edges. */
export const FOV = 17;
export const CAMERA_Z = HALF_H / Math.tan(((FOV / 2) * Math.PI) / 180);

/** Rope anchors: 122px below the canvas top (188px page). */
export const ANCHOR_Y = HALF_H - 122 * PX;
/** Centre sag as a fraction of the visible span (68 / 1440). */
export const SAG_RATIO = 68 / 1440;
export const MAX_SAG = 0.55;
/** Rope continues this far past each screen edge (fraction of the span). */
export const ROPE_EXTEND = 0.35;
/** z = −ARC·x² bow of rope and prints relative to the camera. */
export const ARC = 0.03;
/** Yaw of a print at the screen edge (rad), turned slightly toward the centre. */
export const EDGE_YAW = 0.1;

/** Clip: ~5×22px, from just above the rope down into the print top. */
export const CLIP_W = 5.5 * PX;
export const CLIP_H = 24 * PX;
export const CLIP_TOP = 2 * PX;
/** The print's top edge hangs this far below the rope point. */
export const PRINT_DROP = 19 * PX;

/** Print area (world units²) ≈ 280×380 px; long edge cap. */
export const PRINT_AREA = 2.7;
export const PRINT_MAX_EDGE = 2.3;
/** Nominal clip spacing (423px) and the minimum gap between neighbouring print edges. */
export const SPACING = 423 * PX;
export const MIN_GAP = 0.32;

/** Reveal: one print's reveal length (s) and the stagger between prints (≤ 60 ms per spec 4.1). */
export const REVEAL_PRINT_S = 2.6;
export const REVEAL_STAGGER_S = 0.06;

export interface PrintSize {
  w: number;
  h: number;
}

/** World size of a print from its pixel dimensions: constant area, long edge capped. */
export function printSize(width: number, height: number): PrintSize {
  const aspect = width > 0 && height > 0 ? clamp(width / height, 0.25, 4) : 0.8;
  let w = Math.sqrt(PRINT_AREA * aspect);
  let h = Math.sqrt(PRINT_AREA / aspect);
  const long = Math.max(w, h);
  if (long > PRINT_MAX_EDGE) {
    w *= PRINT_MAX_EDGE / long;
    h *= PRINT_MAX_EDGE / long;
  }
  return { w, h };
}

/** Clip x of each print: nominal spacing, widened so neighbours never come closer than MIN_GAP. */
export function linePositions(sizes: readonly PrintSize[]): number[] {
  const out: number[] = [];
  let x = 0;
  for (let i = 0; i < sizes.length; i++) {
    if (i > 0) x += Math.max(SPACING, (sizes[i - 1].w + sizes[i].w) / 2 + MIN_GAP);
    out.push(x);
  }
  return out;
}

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Stable base tilt of print `index`: ±(1°…3°), sign pseudo-random. */
export function printTilt(index: number): number {
  const mag = 1 + 2 * hash01(index + 0.5);
  const sign = hash01(index * 3.7 + 11) < 0.5 ? -1 : 1;
  return (sign * mag * Math.PI) / 180;
}

/** Total reveal length (s) for `count` prints. */
export function revealTotal(count: number): number {
  return REVEAL_PRINT_S + Math.max(0, count - 1) * REVEAL_STAGGER_S;
}

/** Per-print reveal progress (0..1) from the line's linear reveal progress `p` (0..1 over revealTotal). */
export function staggeredProgress(p: number, index: number, count: number): number {
  if (!Number.isFinite(p) || p >= 1) return 1;
  const t = clamp(p, 0, 1) * revealTotal(count) - index * REVEAL_STAGGER_S;
  return clamp(t / REVEAL_PRINT_S, 0, 1);
}

/** Visible span (anchor to anchor) and sag for a canvas aspect ratio. */
export function ropeSpan(aspect: number): { halfW: number; span: number; sag: number } {
  const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 10;
  const halfW = HALF_H * a;
  const span = 2 * halfW;
  return { halfW, span, sag: Math.min(span * SAG_RATIO, MAX_SAG) };
}

/** Rope height at camera-relative x (the rope is fixed in screen space), clamped past the extension. */
export function ropeHeightAt(rel: number, span: number, a: number): number {
  const half = span / 2;
  const r = clamp(rel, -half * (1 + ROPE_EXTEND * 2), half * (1 + ROPE_EXTEND * 2));
  return ANCHOR_Y + catenaryYWithParam(r + half, span, a);
}

/** Camera-relative depth of the line at `rel`. */
export function arcZ(rel: number): number {
  return -ARC * rel * rel;
}

/**
 * Depth of the ghost spots: behind every print that can be on screen (arcZ of the visible edge ? ?0.26),
 * so a ghost is hidden by the print until it slides out past the edge.
 */
export const GHOST_Z = -0.3;

/**
 * Ghost hiding spots, one per gap between neighbouring prints, just behind a print edge (side
 * alternating), at mid-print height for a print seen a little off-centre. Normal faces the camera.
 */
export function ghostSpots(positions: readonly number[], sizes: readonly PrintSize[], span: number, a: number): GhostSpot[] {
  const spots: GhostSpot[] = [];
  const rel = span * 0.18; // typical camera-relative x of a spot while it is on screen
  const z = GHOST_Z;
  for (let i = 0; i + 1 < positions.length; i++) {
    const right = i % 2 === 0;
    const host = right ? i : i + 1;
    const { w, h } = sizes[host];
    const edge = right ? positions[host] + w / 2 - 0.1 : positions[host] - w / 2 + 0.1;
    const y = ropeHeightAt(rel, span, a) - PRINT_DROP - h * 0.42;
    spots.push({ position: [edge, y, z], normal: [0, 0, 1], side: right ? 'right' : 'left' });
  }
  if (positions.length === 1) {
    const { w, h } = sizes[0];
    const y = ropeHeightAt(0, span, a) - PRINT_DROP - h * 0.42;
    spots.push({ position: [positions[0] + w / 2 - 0.1, y, GHOST_Z], normal: [0, 0, 1], side: 'right' });
    spots.push({ position: [positions[0] - w / 2 + 0.1, y, GHOST_Z], normal: [0, 0, 1], side: 'left' });
  }
  return spots;
}
