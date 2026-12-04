/**
 * Pure maths for the curved gallery hall (no three.js, no React).
 *
 * Coordinate system (world units ≈ metres, y up, the room centre at the origin):
 * - Wall angle `a` is measured from straight ahead (−Z) towards the right (+X):
 *   wall point = (R·sin a, y, −R·cos a). Increasing the angle walks to the right.
 * - Every painting faces the centre: normal = (−sin a, 0, cos a), `rotationY = −a`
 *   (a plane's +Z normal rotated by −a about Y).
 *
 * Layout: works of all series in repository order around the wall. Each niche gets an arc of
 * `nicheWidth + margin` (arc length); every series is padded by half a `seriesGap` on both sides,
 * so the series arcs tile the whole circle. If the content is shorter than the circumference of the
 * minimum radius, margins and gaps are spread; if it is longer, the radius grows until it fits.
 * Niches therefore never overlap.
 */
import type { Artwork, SeriesWithWorks } from '@/lib/data/types';
import type { GhostSpot } from '@/haunted/contracts';

export const TAU = Math.PI * 2;

export const HALL = {
  /** Smallest room radius. */
  minRadius: 9,
  /** Open roof: low enough that the walking camera sees the page backdrop's sky above the wall top. */
  wallHeight: 5.0,
  /** Height of every painting's centre (gallery centre line). */
  centerLine: 1.75,
  /** Paintings are normalised to this area (w·h), then clamped to the height range. */
  paintingArea: 3.2,
  minPaintingHeight: 1.6,
  maxPaintingHeight: 2.2,
  maxPaintingWidth: 4.2,
  /** Niche padding left/right of the painting (each side). */
  nichePad: 0.3,
  /** Straight niche wall above the painting before the round arch starts. */
  nicheTop: 0.3,
  /** Niche floor level (just above the hall floor: full-height alcoves). */
  nicheBase: 0.05,
  /** Bare wall between neighbouring niches (arc length, before spreading). */
  margin: 0.45,
  /** Extra bare wall between two series (arc length, before spreading). */
  seriesGap: 1.4,
  /** The curved niche surface sits this far in front of the wall. */
  nicheInset: 0.03,
  /** Flat paintings float this far in front of the niche (plus the chord sagitta). */
  paintingOffset: 0.08,
  /** Placard size (world units) and gap below the painting. */
  placardWidth: 0.46,
  placardHeight: 0.2,
  placardGap: 0.1,
} as const;

/** Walking camera: distance to the facing wall, sideways offset, eye height, look height. */
export const WALK = {
  viewDistance: 12.4,
  side: 1.6,
  eye: 1.6,
  lookHeight: 1.55,
  fov: 50,
  /** Reveal push: the camera starts this much further back (15%). */
  push: 0.15,
} as const;

export const FOCUS = {
  fov: 40,
  /** Fraction of the view height (or width) the focused painting fills. */
  fill: 0.58,
  /** Shift the painting up by this fraction of its height (keeps the overlay clear). */
  lift: 0.08,
} as const;

/** Scroll distance (px) that walks once round the occupied arc. */
export const SCROLL_PX_PER_TURN = 4200;

export type Vec3 = [number, number, number];

/** Writable xyz target (a THREE.Vector3 satisfies it), so per-frame helpers allocate nothing. */
export interface XYZ {
  x: number;
  y: number;
  z: number;
}

export interface HallWork {
  artwork: Artwork;
  seriesIndex: number;
}

export interface HallItem {
  artworkId: string;
  slug: string;
  /** Index in `items` (and in `hallWorks(series)`). */
  index: number;
  seriesIndex: number;
  /** Centre angle in [0, 2π). */
  angle: number;
  /** Half the angular extent of the niche including half the margin on each side. */
  halfArc: number;
  /** Half the angular extent of the niche itself. */
  nicheHalfArc: number;
  width: number;
  height: number;
  nicheWidth: number;
  nicheHeight: number;
  /** Painting centre (world). */
  position: Vec3;
  rotationY: number;
  /** Unit vector from the wall into the room. */
  normal: Vec3;
}

export interface SeriesArc {
  /** Index into the `series` array passed to `layoutHall`. */
  seriesIndex: number;
  /** Start / end angle, 0 ≤ start < end ≤ 2π (arcs tile the circle, in order). */
  start: number;
  end: number;
  center: number;
}

export interface HallLayout {
  radius: number;
  wallHeight: number;
  items: HallItem[];
  seriesArcs: SeriesArc[];
  /** Angle covered by the layout: 2π when there is at least one work, else 0. */
  totalArc: number;
}

/** All non-secret works in repository order with their series index (parallel to `layout.items`). */
export function hallWorks(series: readonly SeriesWithWorks[]): HallWork[] {
  const out: HallWork[] = [];
  series.forEach((s, seriesIndex) => {
    for (const artwork of s.works) if (!artwork.isSecret) out.push({ artwork, seriesIndex });
  });
  return out;
}

/** Painting size in world units for an image of `width × height` px. */
export function paintingSize(width: number, height: number): { width: number; height: number } {
  const aspect = width > 0 && height > 0 && Number.isFinite(width / height) ? width / height : 0.8;
  let h = Math.min(HALL.maxPaintingHeight, Math.max(HALL.minPaintingHeight, Math.sqrt(HALL.paintingArea / aspect)));
  // Panoramas: cap the width (they get shorter than the usual range instead).
  if (h * aspect > HALL.maxPaintingWidth) h = HALL.maxPaintingWidth / aspect;
  return { width: h * aspect, height: h };
}

/** Niche size around a painting: full-height alcove with a semicircular top. */
export function nicheSize(painting: { width: number; height: number }): { width: number; height: number; archRadius: number } {
  const width = painting.width + HALL.nichePad * 2;
  const archRadius = width / 2;
  const rectTop = HALL.centerLine + painting.height / 2 + HALL.nicheTop;
  return { width, height: rectTop - HALL.nicheBase + archRadius, archRadius };
}

export function wrapAngle(a: number): number {
  if (!Number.isFinite(a)) return 0;
  const r = ((a % TAU) + TAU) % TAU;
  return r >= TAU ? 0 : r;
}

/** Shortest signed difference `to − from`, in (−π, π]. */
export function shortestAngle(from: number, to: number): number {
  let d = wrapAngle(to - from);
  if (d > Math.PI) d -= TAU;
  return d;
}

/** Angular distance between two angles, in [0, π]. */
export function angularDistance(a: number, b: number): number {
  return Math.abs(shortestAngle(a, b));
}

/** Sagitta of a chord of length `chord` on a circle of radius `r`. */
function sagitta(r: number, chord: number): number {
  const h = Math.min(chord / 2, r);
  return r - Math.sqrt(r * r - h * h);
}

export function layoutHall(series: readonly SeriesWithWorks[]): HallLayout {
  const works = hallWorks(series);
  const wallHeight = HALL.wallHeight;
  if (works.length === 0) return { radius: HALL.minRadius, wallHeight, items: [], seriesArcs: [], totalArc: 0 };

  const sizes = works.map(({ artwork }) => {
    const p = paintingSize(artwork.width, artwork.height);
    return { painting: p, niche: nicheSize(p) };
  });
  const groups: { seriesIndex: number; from: number; to: number }[] = [];
  works.forEach((w, i) => {
    const last = groups[groups.length - 1];
    if (last && last.seriesIndex === w.seriesIndex) last.to = i + 1;
    else groups.push({ seriesIndex: w.seriesIndex, from: i, to: i + 1 });
  });

  const nicheTotal = sizes.reduce((sum, s) => sum + s.niche.width, 0);
  const spacingTotal = works.length * HALL.margin + groups.length * HALL.seriesGap;
  const needed = nicheTotal + spacingTotal;
  const radius = Math.max(HALL.minRadius, needed / TAU);
  // Spread margins and gaps so the layout fills the circumference exactly.
  const spread = (TAU * radius - nicheTotal) / spacingTotal;
  const margin = HALL.margin * spread;
  const gap = HALL.seriesGap * spread;

  const items: HallItem[] = [];
  const seriesArcs: SeriesArc[] = [];
  let cursor = 0; // arc length along the wall
  for (const g of groups) {
    const start = cursor;
    cursor += gap / 2;
    for (let i = g.from; i < g.to; i++) {
      const { painting, niche } = sizes[i];
      const slot = niche.width + margin;
      const centerArc = cursor + slot / 2;
      cursor += slot;
      const angle = wrapAngle(centerArc / radius);
      const surface = radius - HALL.nicheInset;
      const rho = surface - sagitta(surface, painting.width) - HALL.paintingOffset;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      items.push({
        artworkId: works[i].artwork.id,
        slug: works[i].artwork.slug,
        index: i,
        seriesIndex: g.seriesIndex,
        angle,
        halfArc: slot / 2 / radius,
        nicheHalfArc: niche.width / 2 / radius,
        width: painting.width,
        height: painting.height,
        nicheWidth: niche.width,
        nicheHeight: niche.height,
        position: [rho * sin, HALL.centerLine, -rho * cos],
        rotationY: -angle,
        normal: [-sin, 0, cos],
      });
    }
    cursor += gap / 2;
    const a0 = start / radius;
    const a1 = Math.min(TAU, cursor / radius);
    seriesArcs.push({ seriesIndex: g.seriesIndex, start: a0, end: a1, center: (a0 + a1) / 2 });
  }
  // Float drift: the last arc closes the circle exactly.
  seriesArcs[seriesArcs.length - 1].end = TAU;
  return { radius, wallHeight, items, seriesArcs, totalArc: TAU };
}

/** Unwrapped angle change for a scroll delta (px). Positive scroll walks right. */
export function scrollDeltaToAngle(delta: number, totalArc: number): number {
  const arc = totalArc > 0 ? totalArc : TAU;
  return (delta * arc) / SCROLL_PX_PER_TURN;
}

/** Absolute scroll position (px) → view angle in [0, 2π). Monotonic within one period. */
export function scrollToAngle(scroll: number, totalArc: number): number {
  return wrapAngle(scrollDeltaToAngle(scroll, totalArc));
}

/** Index of the series arc containing `angle` (`seriesArcs[k].seriesIndex`), or −1 without arcs. */
export function angleToSeriesIndex(angle: number, arcs: readonly SeriesArc[]): number {
  if (arcs.length === 0) return -1;
  const a = wrapAngle(angle);
  for (const arc of arcs) if (a >= arc.start && a < arc.end) return arc.seriesIndex;
  // Only reachable through float edges (a ≈ 2π): pick the closest centre.
  let best = arcs[0];
  for (const arc of arcs) if (angularDistance(a, arc.center) < angularDistance(a, best.center)) best = arc;
  return best.seriesIndex;
}

/** Position in `arcs` (not the series index) of the arc containing `angle`; −1 without arcs. */
export function arcIndexAt(angle: number, arcs: readonly SeriesArc[]): number {
  const seriesIndex = angleToSeriesIndex(angle, arcs);
  return arcs.findIndex((a) => a.seriesIndex === seriesIndex);
}

/** Index of the item whose centre is angularly closest to `angle`; −1 without items. */
export function nearestItem(angle: number, items: readonly HallItem[]): number {
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < items.length; i++) {
    const d = angularDistance(angle, items[i].angle);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

/** Unwrapped target reached by turning from `yaw` to `dest` strictly in direction `dir` (or the shortest way for 0). */
export function turnTowards(yaw: number, dest: number, dir: -1 | 0 | 1): number {
  if (dir === 0) return yaw + shortestAngle(yaw, dest);
  if (dir > 0) return yaw + wrapAngle(dest - yaw);
  return yaw - wrapAngle(yaw - dest);
}

/** Exponential smoothing: approaches the target without overshoot (critically damped feel). */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  if (!(dt > 0) || !(lambda > 0)) return current;
  return target + (current - target) * Math.exp(-lambda * dt);
}

// ---------------------------------------------------------------------------------------------
// Camera poses (allocation-free: write into caller-owned XYZ objects).

/**
 * Walking pose for view angle `yaw`: the camera stands back from the facing wall and a little to
 * the side (the asymmetric, receding-wall view of the reference), looking at the wall point at `yaw`.
 * `push` 0 = reveal start (15% further back), 1 = settled.
 */
export function writeWalkPose(yaw: number, radius: number, push: number, outPos: XYZ, outTarget: XYZ): void {
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const forward = radius - WALK.viewDistance;
  // Keep the camera well inside small rooms.
  const limit = radius - 1.5;
  const back = Math.max(forward, -Math.sqrt(Math.max(0, limit * limit - WALK.side * WALK.side)));
  const tx = radius * 0.98 * sin;
  const tz = -radius * 0.98 * cos;
  // forward axis d = (sin, 0, −cos), right axis r = (cos, 0, sin)
  let px = back * sin + WALK.side * cos;
  let pz = -back * cos + WALK.side * sin;
  let py: number = WALK.eye;
  const k = 1 + WALK.push * (1 - easeInOut(clamp01(push)));
  px = tx + (px - tx) * k;
  pz = tz + (pz - tz) * k;
  py = WALK.lookHeight + (py - WALK.lookHeight) * k;
  outPos.x = px;
  outPos.y = py;
  outPos.z = pz;
  outTarget.x = tx;
  outTarget.y = WALK.lookHeight;
  outTarget.z = tz;
}

/** Distance in front of a painting so it fills `FOCUS.fill` of the view at `fovDeg` and `aspect`. */
export function focusDistance(item: Pick<HallItem, 'width' | 'height'>, fovDeg: number, aspect: number): number {
  const t = Math.tan(((fovDeg * Math.PI) / 180) / 2);
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1.6;
  const byHeight = item.height / FOCUS.fill / (2 * t);
  const byWidth = item.width / FOCUS.fill / (2 * t * a);
  return Math.max(byHeight, byWidth);
}

/** "Look closer" pose: straight in front of the painting, centred (slightly lifted on screen). */
export function writeFocusPose(item: HallItem, aspect: number, outPos: XYZ, outTarget: XYZ): void {
  const d = focusDistance(item, FOCUS.fov, aspect);
  const [x, y, z] = item.position;
  const [nx, , nz] = item.normal;
  const ty = y - item.height * FOCUS.lift;
  outTarget.x = x;
  outTarget.y = ty;
  outTarget.z = z;
  outPos.x = x + nx * d;
  outPos.y = ty;
  outPos.z = z + nz * d;
}

/** Pointer parallax: swings `target` sideways (yaw offset) and up (pitch offset) at distance `dist`. */
export function applyParallax(target: XYZ, yaw: number, lookX: number, lookY: number, dist: number): void {
  target.x += Math.cos(yaw) * lookX * dist;
  target.z += Math.sin(yaw) * lookX * dist;
  target.y += lookY * dist;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function easeInOut(t: number): number {
  return t * t * (3 - 2 * t);
}

// ---------------------------------------------------------------------------------------------
// Reveal schedule

export interface RevealSchedule {
  /** Seconds of one surface's reveal. */
  duration: number;
  /** Total seconds of the whole hall reveal (duration + largest delay). */
  total: number;
  room: number;
  niches: number;
  /** Delay per item (seconds), nearest to the starting view first. */
  items: number[];
}

/** Stagger: room first, niches, then paintings by angular distance from `yaw` (≤ 45 ms apart, ≤ 0.9 s spread). */
export function revealSchedule(items: readonly HallItem[], yaw: number, duration: number): RevealSchedule {
  const order = items.map((it, i) => ({ i, d: angularDistance(yaw, it.angle) })).sort((a, b) => a.d - b.d);
  const step = items.length > 1 ? Math.min(0.045, 0.9 / (items.length - 1)) : 0;
  const delays = new Array<number>(items.length).fill(0);
  order.forEach((o, rank) => {
    delays[o.i] = 0.3 + rank * step;
  });
  const maxDelay = items.length ? Math.max(...delays) : 0.15;
  return { duration, total: duration + maxDelay, room: 0, niches: 0.15, items: delays };
}

/** Per-surface reveal progress from the global hall progress (0..1 over `total` seconds). */
export function staggeredProgress(global: number, total: number, delay: number, duration: number): number {
  if (!(duration > 0) || global >= 1) return 1;
  return clamp01((clamp01(global) * total - delay) / duration);
}

// ---------------------------------------------------------------------------------------------
// Haunted ghost spots

/** Hiding spots just beside each painting (alternating right / left / top), slightly behind it. */
export function ghostSpots(layout: HallLayout): GhostSpot[] {
  const sides: GhostSpot['side'][] = ['right', 'left', 'top'];
  return layout.items.map((it, i) => {
    const side = sides[i % 3];
    const [x, y, z] = it.position;
    const [nx, , nz] = it.normal;
    // viewer's right when facing the painting: (cos a, 0, sin a)
    const rx = Math.cos(it.angle);
    const rz = Math.sin(it.angle);
    const along = side === 'top' ? 0 : (side === 'right' ? 1 : -1) * (it.width / 2);
    const up = side === 'top' ? it.height / 2 : it.height * 0.18;
    const back = -0.04;
    return {
      position: [x + rx * along + nx * back, y + up, z + rz * along + nz * back],
      normal: [nx, 0, nz],
      side,
    };
  });
}
