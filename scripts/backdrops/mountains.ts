/**
 * Art generator for the Mountains-with-waterfall backdrop (spec scene-backdrops, task 6).
 *
 *   npx tsx -e "import('./scripts/backdrops/mountains.ts').then(m=>m.generate('public/backdrops/mountains'))"
 *
 * Writes AVIF (q55) + WebP (q80) into `outDir`:
 *   sky-day, sky-night         opaque gradient skies (stars and moon are drawn in the shader)
 *   far, midfar, hills, near   seamless horizontal tiles, transparent above their ridge
 *   cliff                      the waterfall massif (a feature texture placed once per panorama turn)
 *   falls-mask                 grayscale mask of the falling water + plunge pool, aligned with `cliff`
 *
 * Everything is procedural SVG rasterized by sharp/librsvg from a seeded PRNG: same seed в†’ same files.
 * Geometry shared with the scene lives in `src/backdrop/scenes/mountains/layout.ts`.
 * Seamless tiles: ridges are periodic over the tile (whole-cycle noise), discrete items are drawn at tв€’1, t, t+1, the
 * SVG is rendered with a padding on both sides and the seam is cross-faded with the wrapped neighbour, so filters
 * (displacement, grain) wrap too.
 */
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import {
  CLIFF_PROFILE,
  FALLS,
  NEAR_TALL_PINES,
  fallHalfWidth,
  layer,
  profileY,
  type MountainLayerSpec,
} from '../../src/backdrop/scenes/mountains/layout';

/* ------------------------------------------------------------------------------------------------ randomness */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer hash в†’ [0, 1). */
function hash2(a: number, b: number): number {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Value noise in [-1, 1], periodic in t with period 1 (`cells` whole cells per period). */
function noise1(t: number, cells: number, seed: number): number {
  const x = t * cells;
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash2(mod(i, cells), seed * 131 + cells);
  const b = hash2(mod(i + 1, cells), seed * 131 + cells);
  return (a + (b - a) * u) * 2 - 1;
}

function fbm1(t: number, cells: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += noise1(t, cells << o, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Ridged fbm in [0, 1]: sharp crests. */
function ridged1(t: number, cells: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(noise1(t, cells << o, seed + o * 29));
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

const wrapSigned = (v: number) => v - Math.round(v);

/* ------------------------------------------------------------------------------------------------ colour */

function hex(c: string): [number, number, number] {
  const v = parseInt(c.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function mixHex(a: string, b: string, t: number): string {
  const x = hex(a);
  const y = hex(b);
  const m = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${m.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/* ------------------------------------------------------------------------------------------------ svg helpers */

const n = (v: number) => (Math.round(v * 10) / 10).toString();
type Pt = [number, number];

function polyD(pts: readonly Pt[], close = true): string {
  let d = '';
  for (let i = 0; i < pts.length; i++) d += `${i ? 'L' : 'M'}${n(pts[i][0])} ${n(pts[i][1])}`;
  return close ? d + 'Z' : d;
}

/** Smooth closed/open path through points (Catmull-Rom в†’ cubic BГ©zier). */
function smoothD(pts: readonly Pt[], close = true): string {
  if (pts.length < 3) return polyD(pts, close);
  let d = `M${n(pts[0][0])} ${n(pts[0][1])}`;
  const len = pts.length;
  for (let i = 0; i < (close ? len : len - 1); i++) {
    const p0 = pts[close ? mod(i - 1, len) : Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[close ? mod(i + 1, len) : i + 1];
    const p3 = pts[close ? mod(i + 2, len) : Math.min(len - 1, i + 2)];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(p2[0])} ${n(p2[1])}`;
  }
  return close ? d + 'Z' : d;
}

interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}
const regionAttrs = (r: Region) => `filterUnits="userSpaceOnUse" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}"`;

/** Organic edges: low-frequency turbulence displaces the silhouette and everything painted inside it. */
function organicFilter(id: string, r: Region, seed: number, freq: number, scale: number): string {
  return (
    `<filter id="${id}" ${regionAttrs(r)} color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="${freq} ${freq * 2.2}" numOctaves="3" seed="${seed}" result="t"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="t" scale="${scale}" xChannelSelector="R" yChannelSelector="G"/>` +
    '</filter>'
  );
}

/** Painterly mottle (horizontal brush streaks) + fine grain, soft-light blended and kept inside the alpha. */
function paintFilter(id: string, r: Region, seed: number, mottle: number, grain: number): string {
  const lo = (s: number) => (0.5 - s / 2).toFixed(3);
  const hi = (s: number) => (0.5 + s / 2).toFixed(3);
  const tf = (s: number) =>
    `<feFuncR type="table" tableValues="${lo(s)} ${hi(s)}"/><feFuncG type="table" tableValues="${lo(s)} ${hi(s)}"/><feFuncB type="table" tableValues="${lo(s)} ${hi(s)}"/><feFuncA type="linear" slope="0" intercept="1"/>`;
  return (
    `<filter id="${id}" ${regionAttrs(r)} color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.0035 0.03" numOctaves="3" seed="${seed}" result="m0"/>` +
    '<feColorMatrix in="m0" type="saturate" values="0" result="m1"/>' +
    `<feComponentTransfer in="m1" result="m2">${tf(mottle)}</feComponentTransfer>` +
    '<feBlend in="m2" in2="SourceGraphic" mode="soft-light" result="a"/>' +
    `<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="${seed + 7}" result="g0"/>` +
    '<feColorMatrix in="g0" type="saturate" values="0" result="g1"/>' +
    `<feComponentTransfer in="g1" result="g2">${tf(grain)}</feComponentTransfer>` +
    '<feBlend in="g2" in2="a" mode="soft-light" result="b"/>' +
    '<feComposite in="b" in2="SourceGraphic" operator="in"/>' +
    '</filter>'
  );
}

function blurFilter(id: string, r: Region, std: number | string): string {
  return `<filter id="${id}" ${regionAttrs(r)}><feGaussianBlur stdDeviation="${std}"/></filter>`;
}

function linearV(id: string, stops: readonly [number, string, number?][], y1: number, y2: number): string {
  return (
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${n(y1)}" x2="0" y2="${n(y2)}">` +
    stops.map(([o, c, a]) => `<stop offset="${o.toFixed(4)}" stop-color="${c}" stop-opacity="${a ?? 1}"/>`).join('') +
    '</linearGradient>'
  );
}

function radial(id: string, cx: number, cy: number, r: number, stops: readonly [number, string, number][], sy = 1): string {
  const tr = sy === 1 ? '' : ` gradientTransform="translate(${n(cx)} ${n(cy)}) scale(1 ${sy}) translate(${n(-cx)} ${n(-cy)})"`;
  return (
    `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"${tr}>` +
    stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('') +
    '</radialGradient>'
  );
}

/* ------------------------------------------------------------------------------------------------ canvas mapping */

/** Maps screen units of one layer rect to texture pixels; tiled layers render with padding for the seam blend. */
class LayerCanvas {
  readonly W: number;
  readonly H: number;
  readonly pad: number;
  readonly sx: number;
  readonly sy: number;
  constructor(
    readonly spec: MountainLayerSpec,
    readonly tiled: boolean,
  ) {
    [this.W, this.H] = spec.texture;
    this.pad = tiled ? 320 : 0;
    this.sx = this.W / spec.width;
    this.sy = this.H / spec.height;
  }
  /** tile coordinate t (0..1 across the tile) в†’ px */
  X(t: number): number {
    return t * this.W;
  }
  /** screen y (units) в†’ px (y down) */
  Y(y: number): number {
    return (this.spec.y0 + this.spec.height - y) * this.sy;
  }
  /** length in units в†’ px (horizontal scale; layers are near-isotropic) */
  L(u: number): number {
    return u * this.sx;
  }
  get region(): Region {
    return { x: -this.pad, y: -40, w: this.W + 2 * this.pad, h: this.H + 80 };
  }
  /** t range to sample so the padding is covered */
  get tMin(): number {
    return -this.pad / this.W - 0.01;
  }
  get tMax(): number {
    return 1 + this.pad / this.W + 0.01;
  }
  svg(defs: string, body: string): string {
    const vw = this.W + 2 * this.pad;
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${this.H}" viewBox="${-this.pad} 0 ${vw} ${this.H}">` +
      `<defs>${defs}</defs>${body}</svg>`
    );
  }
  /** copies of a tile-periodic item that touch the rendered range */
  copies(t: number, halfWidthT: number): number[] {
    const out: number[] = [];
    for (const k of [-1, 0, 1]) {
      const c = t + k;
      if (c + halfWidthT >= this.tMin && c - halfWidthT <= this.tMax) out.push(c);
    }
    return out;
  }
}

/* ------------------------------------------------------------------------------------------------ shapes */

/** A stylised pine: zig-zag tiers + trunk. (x, yb) = trunk base in px. */
function pineD(x: number, yb: number, h: number, w: number, r: () => number): string {
  const tiers = 6 + Math.floor(r() * 4);
  const top = yb - h;
  const trunkH = h * 0.06;
  const crownBottom = yb - trunkH;
  const ch = crownBottom - top;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 1; i <= tiers; i++) {
    const f = i / tiers;
    const y = top + ch * f;
    const spread = (w / 2) * f ** 0.9;
    left.push([x - spread * (0.82 + r() * 0.36), y + (r() - 0.3) * ch * 0.03]);
    right.push([x + spread * (0.82 + r() * 0.36), y + (r() - 0.3) * ch * 0.03]);
    if (i < tiers) {
      const yi = y - (ch / tiers) * (0.18 + r() * 0.12);
      left.push([x - spread * (0.42 + r() * 0.12), yi]);
      right.push([x + spread * (0.42 + r() * 0.12), yi]);
    }
  }
  const tw = Math.max(1, w * 0.045);
  const pts: Pt[] = [[x + (r() - 0.5) * w * 0.04, top], ...left, [x - tw, crownBottom], [x - tw * 0.9, yb + 2], [x + tw * 0.9, yb + 2], [x + tw, crownBottom], ...right.reverse()];
  return polyD(pts);
}

/** A boulder: noisy ellipse with a flattened, buried bottom. */
function rockPts(cx: number, cy: number, rx: number, ry: number, r: () => number): Pt[] {
  const pts: Pt[] = [];
  const k = 14;
  const ph = r() * 10;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2;
    const rr = 1 + 0.12 * Math.sin(a * 3 + ph) + (r() - 0.5) * 0.14;
    let y = cy - Math.sin(a) * ry * rr;
    if (y > cy + ry * 0.35) y = cy + ry * 0.35 + (y - cy - ry * 0.35) * 0.2;
    pts.push([cx + Math.cos(a) * rx * rr, y]);
  }
  return pts;
}

/** A tuft of grass blades. */
function tuftD(x: number, yb: number, size: number, r: () => number): string {
  const blades = 5 + Math.floor(r() * 6);
  let d = '';
  for (let i = 0; i < blades; i++) {
    const x0 = x + (r() - 0.5) * size * 0.9;
    const len = size * (0.5 + r() * 0.8);
    const lean = (r() - 0.5) * size * 0.9 + (x0 - x) * 0.6;
    const bw = Math.max(0.8, size * 0.05);
    d +=
      `M${n(x0 - bw)} ${n(yb)}Q${n(x0 + lean * 0.25)} ${n(yb - len * 0.6)} ${n(x0 + lean)} ${n(yb - len)}` +
      `Q${n(x0 + lean * 0.3 + bw)} ${n(yb - len * 0.55)} ${n(x0 + bw)} ${n(yb)}Z`;
  }
  return d;
}

/* ------------------------------------------------------------------------------------------------ ranges */

interface Peak {
  t: number;
  /** crest height (screen y) */
  h: number;
  /** half widths left / right (tile units) */
  wl: number;
  wr: number;
  /** profile exponent: > 1 concave (pointy), < 1 convex (domed) */
  k: number;
}

interface RangeStyle {
  seed: number;
  peaks: readonly Peak[];
  base: number;
  detailCells: number;
  detailAmp: number;
  body: [string, string];
  lit: string;
  litAlpha: number;
  gully: string;
  rim: string;
  rimWidth: number;
  rimAlpha: number;
  haze: string;
  hazeTop: number;
  hazeAlpha: number;
  snow?: { line: number; lit: string; shadow: string };
  organic: { freq: number; scale: number };
  paint: { mottle: number; grain: number };
}

function peakOwn(p: Peak, t: number, base: number): number {
  const d = wrapSigned(t - p.t);
  const w = d < 0 ? p.wl : p.wr;
  const s = 1 - Math.abs(d) / w;
  return s > 0 ? base + (p.h - base) * s ** p.k : -Infinity;
}

function rangeHeight(st: RangeStyle, t: number): number {
  let h = st.base + 0.012 * fbm1(t, 3, 2, st.seed + 3);
  for (const p of st.peaks) h = Math.max(h, peakOwn(p, t, st.base));
  const elev = clamp((h - st.base) / 0.25);
  h += st.detailAmp * (ridged1(t, st.detailCells, 4, st.seed) - 0.5) * (0.35 + 0.65 * elev);
  h += st.detailAmp * 0.25 * fbm1(t, st.detailCells * 8, 2, st.seed + 9);
  return h;
}

/** Paints a periodic mountain range: silhouette, lit facets, gullies, snow, rim light, base haze, grain. */
function rangeLayer(c: LayerCanvas, st: RangeStyle, extraBody = '', extraDefs = ''): string {
  const step = 2 / c.sx; // ~2 px in units
  const samples: { t: number; y: number }[] = [];
  for (let x = c.tMin * c.spec.width; x <= c.tMax * c.spec.width; x += step) {
    const t = x / c.spec.width;
    samples.push({ t, y: rangeHeight(st, t) });
  }
  const H = c.H + 40;
  const ridge: Pt[] = samples.map((s) => [c.X(s.t), c.Y(s.y)]);
  const sil = polyD([...ridge, [ridge[ridge.length - 1][0], H], [ridge[0][0], H]]);
  const r = mulberry32(st.seed * 7 + 1);

  // lit facets: the sun-facing (left) face of each peak, bounded by a wobbly spine falling to the right of the crest
  const facets: string[] = [];
  const gullies: string[] = [];
  for (const p0 of st.peaks) {
    for (const pt of c.copies(p0.t, Math.max(p0.wl, p0.wr))) {
      const p = { ...p0, t: pt };
      let tStart = p.t;
      for (let t = p.t; t > p.t - p.wl; t -= step / c.spec.width) {
        if (peakOwn(p0, t, st.base) < rangeHeight(st, t) - 0.03) break;
        tStart = t;
      }
      const top: Pt[] = [];
      for (let t = tStart; t <= p.t; t += step / c.spec.width) top.push([c.X(t), c.Y(rangeHeight(st, t))]);
      const crest: Pt = [c.X(p.t), c.Y(rangeHeight(st, p.t))];
      const spine: Pt[] = [crest];
      const drop = p.h - st.base + 0.1;
      for (let i = 1; i <= 6; i++) {
        const f = i / 6;
        spine.push([c.X(p.t + p.wr * 0.22 * f + (r() - 0.5) * p.wr * 0.05), c.Y(p.h - drop * f)]);
      }
      const facet = [...top, ...spine, [spine[spine.length - 1][0], H] as Pt, [c.X(tStart), H] as Pt];
      facets.push(polyD(facet));
      // gullies on the lit face, parallel-ish to the spine
      const g = 2 + Math.floor(r() * 3);
      for (let i = 0; i < g; i++) {
        const tt = tStart + (p.t - tStart) * (0.3 + r() * 0.65);
        const y0 = rangeHeight(st, tt);
        const len = (y0 - st.base) * (0.35 + r() * 0.45);
        const pts: Pt[] = [];
        for (let j = 0; j <= 5; j++) {
          const f = j / 5;
          pts.push([c.X(tt + p.wr * 0.1 * f + (r() - 0.5) * 0.004), c.Y(y0 - 0.004 - len * f)]);
        }
        gullies.push(`<path d="${polyD(pts, false)}" fill="none" stroke="${st.gully}" stroke-width="${n(1.2 + r() * 1.8)}" stroke-opacity="${n(0.18 + r() * 0.2)}" stroke-linecap="round"/>`);
      }
    }
  }

  // rim light: inner band along rising (sun-facing) slopes, tapered by slope
  const rims: string[] = [];
  let run: { up: Pt[]; lo: Pt[] } | null = null;
  const flush = () => {
    if (run && run.up.length > 3) rims.push(polyD([...run.up, ...run.lo.reverse()]));
    run = null;
  };
  for (let i = 1; i < ridge.length - 1; i++) {
    const [x0, y0] = ridge[i - 1];
    const [x1, y1] = ridge[i + 1];
    const slope = -(y1 - y0) / (x1 - x0); // > 0 rising to the right
    const w = st.rimWidth * smooth(0.12, 0.7, slope);
    if (w > 0.35) {
      const tx = x1 - x0;
      const ty = y1 - y0;
      const len = Math.hypot(tx, ty);
      const nx = -ty / len;
      const ny = tx / len;
      run ??= { up: [], lo: [] };
      run.up.push(ridge[i]);
      run.lo.push([ridge[i][0] + nx * w, ridge[i][1] + ny * w]);
    } else flush();
  }
  flush();

  // snow caps
  let snow = '';
  let snowLit = '';
  if (st.snow) {
    const line = (t: number) => st.snow!.line + 0.012 * fbm1(t, 24, 3, st.seed + 41) - 0.035 * Math.max(0, Math.sin(t * Math.PI * 2 * 37 + 1.3)) ** 8 - 0.02 * Math.max(0, noise1(t, 61, st.seed + 5)) ** 2;
    let up: Pt[] = [];
    let lo: Pt[] = [];
    const runs: string[] = [];
    for (const s of samples) {
      const sl = line(s.t);
      if (s.y > sl) {
        up.push([c.X(s.t), c.Y(s.y) - 1]);
        lo.push([c.X(s.t), c.Y(sl)]);
      } else if (up.length) {
        if (up.length > 2) runs.push(polyD([...up, ...lo.reverse()]));
        up = [];
        lo = [];
      }
    }
    if (up.length > 2) runs.push(polyD([...up, ...lo.reverse()]));
    snow = `<path d="${runs.join('')}" fill="${st.snow.shadow}"/>`;
    snowLit = `<g clip-path="url(#litclip)"><path d="${runs.join('')}" fill="${st.snow.lit}"/></g>`;
  }

  const id = `L${st.seed}`;
  const defs =
    organicFilter(`org${id}`, c.region, st.seed % 997, st.organic.freq, st.organic.scale) +
    paintFilter(`paint${id}`, c.region, (st.seed * 3) % 991, st.paint.mottle, st.paint.grain) +
    linearV(`body${id}`, [[0, st.body[0]], [1, st.body[1]]], c.Y(st.base + 0.25), c.Y(st.base - 0.1)) +
    linearV(`litg${id}`, [[0, st.lit, st.litAlpha], [0.6, st.lit, st.litAlpha * 0.5], [1, st.lit, 0]], c.Y(Math.max(...st.peaks.map((p) => p.h))), c.Y(st.hazeTop - 0.03)) +
    linearV(`haze${id}`, [[0, st.haze, 0], [1, st.haze, st.hazeAlpha]], c.Y(st.hazeTop), c.H) +
    `<clipPath id="sil${id}"><path d="${sil}"/></clipPath>` +
    `<clipPath id="litclip"><path d="${facets.join('')}"/></clipPath>` +
    extraDefs;

  const body =
    `<g filter="url(#paint${id})">` +
    `<g filter="url(#org${id})">` +
    `<path d="${sil}" fill="url(#body${id})"/>` +
    `<g clip-path="url(#sil${id})">` +
    `<path d="${facets.join('')}" fill="url(#litg${id})"/>` +
    gullies.join('') +
    snow +
    snowLit +
    `<path d="${rims.join('')}" fill="${st.rim}" fill-opacity="${st.rimAlpha}"/>` +
    `<rect x="${-c.pad}" y="${n(c.Y(st.hazeTop))}" width="${c.W + 2 * c.pad}" height="${n(c.H - c.Y(st.hazeTop) + 40)}" fill="url(#haze${id})"/>` +
    '</g></g>' +
    extraBody +
    '</g>';
  return c.svg(defs, body);
}

/* ------------------------------------------------------------------------------------------------ sky */

const DAY = {
  sky: ['#6ea3cc', '#8fb8d8', '#b9d0da', '#e9dcc4', '#f6d9b0', '#f6c99e', '#f0b98f'],
  sunGlow: '#ffe6b8',
  sunCore: '#fff8e8',
  cloud: '#fff4e6',
  cloudUnder: '#f2c3a6',
  cloudShade: '#c9bfcc',
};

function skySvg(night: boolean): string {
  const c = new LayerCanvas(layer('sky'), true);
  const r = mulberry32(night ? 902 : 901);
  const stopsY = [0.56, 0.36, 0.2, 0.1, 0.03, -0.05, -0.56];
  const colours = night ? ['#0a0f2e', '#151a42', '#232658', '#2c3a68', '#2e5b6c', '#25495c', '#1b3445'] : DAY.sky;
  const y0 = c.Y(0.56);
  const y1 = c.Y(-0.56);
  const grad = linearV(
    'sky',
    stopsY.map((y, i) => [(c.Y(y) - y0) / (y1 - y0), colours[i]] as [number, string]),
    y0,
    y1,
  );
  let defs = grad + paintFilter('paint', c.region, night ? 77 : 71, 0.05, 0.05) + blurFilter('soft', c.region, 2.2) + blurFilter('vsoft', c.region, 9);
  let body = `<rect x="${-c.pad}" y="-40" width="${c.W + 2 * c.pad}" height="${c.H + 80}" fill="url(#sky)"/>`;

  // horizon glow (wide soft band) and, by day, the sun
  if (!night) {
    const sunT = 0.28;
    const sy = c.Y(0.125);
    for (const t of c.copies(sunT, 0.45)) {
      const sx = c.X(t);
      const k = Math.round(t * 1000);
      defs +=
        radial(`glowA${k}`, sx, sy, c.L(0.95), [[0, DAY.sunGlow, 0.75], [0.25, DAY.sunGlow, 0.38], [0.6, '#ffd9a8', 0.12], [1, '#ffd9a8', 0]], 0.62) +
        radial(`glowB${k}`, sx, sy, c.L(0.2), [[0, '#fffaf0', 0.95], [0.3, '#fff0cf', 0.55], [1, '#ffe6b8', 0]]);
      body += `<rect x="${-c.pad}" y="-40" width="${c.W + 2 * c.pad}" height="${c.H + 80}" fill="url(#glowA${k})"/>`;
      body += `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(c.L(0.2))}" fill="url(#glowB${k})"/>`;
      body += `<circle cx="${n(sx)}" cy="${n(sy)}" r="${n(c.L(0.026))}" fill="${DAY.sunCore}" filter="url(#soft)"/>`;
    }
  } else {
    // teal horizon glow + a faint milky band
    defs += linearV('hglow', [[0, '#3f8c8f', 0], [0.6, '#3f8c8f', 0.22], [1, '#3f8c8f', 0]], c.Y(0.16), c.Y(-0.06));
    body += `<rect x="${-c.pad}" y="${n(c.Y(0.16))}" width="${c.W + 2 * c.pad}" height="${n(c.Y(-0.06) - c.Y(0.16))}" fill="url(#hglow)"/>`;
    for (const t of c.copies(0.55, 0.6)) {
      const cx = c.X(t);
      body += `<ellipse cx="${n(cx)}" cy="${n(c.Y(0.36))}" rx="${n(c.L(0.75))}" ry="${n(c.L(0.07))}" transform="rotate(-14 ${n(cx)} ${n(c.Y(0.36))})" fill="#6a5aa6" fill-opacity="0.16" filter="url(#vsoft)"/>`;
      body += `<ellipse cx="${n(cx + c.L(0.1))}" cy="${n(c.Y(0.35))}" rx="${n(c.L(0.5))}" ry="${n(c.L(0.018))}" transform="rotate(-14 ${n(cx)} ${n(c.Y(0.36))})" fill="#0d1030" fill-opacity="0.25" filter="url(#vsoft)"/>`;
    }
  }

  // painterly cloud bands: overlapping ellipses with a warm underside (day) / moonlit top edge (night)
  const bands = [
    { t: 0.07, y: 0.37, len: 0.5, th: 0.02 },
    { t: 0.36, y: 0.44, len: 0.75, th: 0.024 },
    { t: 0.6, y: 0.31, len: 0.42, th: 0.014 },
    { t: 0.8, y: 0.41, len: 0.55, th: 0.02 },
    { t: 0.2, y: 0.25, len: 0.34, th: 0.011 },
    { t: 0.93, y: 0.24, len: 0.28, th: 0.01 },
    { t: 0.5, y: 0.2, len: 0.3, th: 0.008 },
  ];
  for (const b of bands) {
    const lenT = b.len / c.spec.width;
    const blobs: { t: number; dy: number; rx: number; ry: number }[] = [];
    const k = 7 + Math.floor(r() * 6);
    for (let i = 0; i < k; i++) {
      const f = (i / (k - 1)) * 2 - 1;
      blobs.push({ t: b.t + f * lenT * 0.5 + (r() - 0.5) * lenT * 0.08, dy: (r() - 0.5) * b.th * 0.8, rx: b.len * (0.12 + r() * 0.12) * (1 - Math.abs(f) * 0.45), ry: b.th * (0.55 + r() * 0.6) * (1 - Math.abs(f) * 0.5) });
    }
    const draw = (col: string, op: number, dyOff: number, scale: number) =>
      blobs
        .flatMap((bl) => c.copies(bl.t, 0.3).map((t) => `<ellipse cx="${n(c.X(t))}" cy="${n(c.Y(b.y + bl.dy + dyOff))}" rx="${n(c.L(bl.rx * scale))}" ry="${n(c.L(bl.ry * scale))}" fill="${col}" fill-opacity="${op}"/>`))
        .join('');
    if (night) {
      body += `<g filter="url(#soft)">${draw('#2a2d5c', 0.7, 0, 1)}${draw('#7f8fc4', 0.22, b.th * 0.35, 0.8)}</g>`;
    } else {
      body += `<g filter="url(#soft)">${draw(DAY.cloudShade, 0.35, -b.th * 0.15, 1.05)}${draw(DAY.cloudUnder, 0.75, -b.th * 0.05, 1)}${draw(DAY.cloud, 0.85, b.th * 0.3, 0.82)}</g>`;
    }
  }
  return c.svg(defs, `<g filter="url(#paint)">${body}</g>`);
}

/* ------------------------------------------------------------------------------------------------ far + mid ranges */

function farSvg(): string {
  const c = new LayerCanvas(layer('far'), true);
  return rangeLayer(c, {
    seed: 11,
    base: -0.03,
    peaks: [
      { t: 0.0, h: 0.285, wl: 0.13, wr: 0.15, k: 1.35 },
      { t: 0.09, h: 0.2, wl: 0.07, wr: 0.08, k: 1.2 },
      { t: 0.19, h: 0.235, wl: 0.08, wr: 0.1, k: 1.3 },
      { t: 0.32, h: 0.17, wl: 0.08, wr: 0.07, k: 1.1 },
      { t: 0.45, h: 0.205, wl: 0.07, wr: 0.09, k: 1.25 },
      { t: 0.6, h: 0.18, wl: 0.08, wr: 0.07, k: 1.1 },
      { t: 0.72, h: 0.215, wl: 0.07, wr: 0.08, k: 1.3 },
      { t: 0.82, h: 0.25, wl: 0.08, wr: 0.11, k: 1.35 },
      { t: 0.92, h: 0.19, wl: 0.06, wr: 0.07, k: 1.2 },
    ],
    detailCells: 40,
    detailAmp: 0.018,
    body: ['#a5b8d2', '#bcc7d8'],
    lit: '#eadbd6',
    litAlpha: 0.75,
    gully: '#8e9fbd',
    rim: '#ffefd6',
    rimWidth: 3,
    rimAlpha: 0.7,
    haze: '#f6dcc0',
    hazeTop: 0.12,
    hazeAlpha: 0.95,
    snow: { line: 0.165, lit: '#f8f3ec', shadow: '#c6cde2' },
    organic: { freq: 0.012, scale: 5 },
    paint: { mottle: 0.1, grain: 0.05 },
  });
}

function midfarSvg(): string {
  const c = new LayerCanvas(layer('midfar'), true);
  return rangeLayer(c, {
    seed: 23,
    base: -0.12,
    peaks: [
      { t: -0.11, h: 0.1, wl: 0.07, wr: 0.08, k: 1.25 },
      { t: 0.1, h: 0.115, wl: 0.07, wr: 0.09, k: 1.3 },
      { t: 0.2, h: 0.06, wl: 0.06, wr: 0.07, k: 1.0 },
      { t: 0.31, h: 0.13, wl: 0.07, wr: 0.08, k: 1.35 },
      { t: 0.44, h: 0.05, wl: 0.08, wr: 0.06, k: 0.9 },
      { t: 0.56, h: 0.09, wl: 0.06, wr: 0.08, k: 1.2 },
      { t: 0.68, h: 0.125, wl: 0.07, wr: 0.07, k: 1.35 },
      { t: 0.79, h: 0.07, wl: 0.07, wr: 0.07, k: 1.05 },
    ],
    detailCells: 52,
    detailAmp: 0.016,
    body: ['#6f8fb0', '#86a0bb'],
    lit: '#c9bcbc',
    litAlpha: 0.62,
    gully: '#56759a',
    rim: '#ffe2b0',
    rimWidth: 3.5,
    rimAlpha: 0.75,
    haze: '#eed2bb',
    hazeTop: 0.0,
    hazeAlpha: 0.9,
    snow: { line: 0.075, lit: '#f4f1ea', shadow: '#aebbd5' },
    organic: { freq: 0.011, scale: 6 },
    paint: { mottle: 0.12, grain: 0.05 },
  });
}

/* ------------------------------------------------------------------------------------------------ hills (forest) */

function forestRow(c: LayerCanvas, seed: number, groundY: (t: number) => number, opt: { spacing: number; hMin: number; hMax: number; w: number; sink: number; colour: string; litEdge?: string }): string {
  const r = mulberry32(seed);
  const items: { t: number; h: number; w: number; s: number; dy: number }[] = [];
  for (let t = 0; t < 1; ) {
    // clusters and clearings: density follows a slow periodic noise
    const dens = 0.5 + 0.5 * fbm1(t, 9, 2, seed + 11);
    const clump = 0.5 + 0.5 * fbm1(t, 7, 2, seed);
    const h = opt.hMin + (opt.hMax - opt.hMin) * (0.25 + 0.75 * clump * r() ** 0.5);
    if (dens > 0.3 || r() < 0.15) {
      // trees sit at uneven depths: some slightly up the slope, some down
      items.push({ t, h, w: h * opt.w * (0.75 + r() * 0.5), s: r() * 1e6, dy: (r() - 0.5) * 0.02 });
    }
    t += (opt.spacing * (0.4 + r() * 1.2) * (dens < 0.35 ? 2.2 : 1)) / c.spec.width;
  }
  items.sort((a, b) => b.dy - a.dy);
  let lit = '';
  let dark = '';
  for (const it of items) {
    for (const t of c.copies(it.t, 0.05)) {
      const x = c.X(t);
      const yb = c.Y(groundY(it.t) - opt.sink + it.dy);
      const rr = mulberry32(Math.floor(it.s));
      const d = pineD(x, yb, c.L(it.h), c.L(it.w), rr);
      if (opt.litEdge) lit += d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_m, a: string, b: string) => `${n(Number(a) - 1.6)} ${b}`);
      dark += d;
    }
  }
  return (opt.litEdge ? `<path d="${lit}" fill="${opt.litEdge}"/>` : '') + `<path d="${dark}" fill="${opt.colour}"/>`;
}

function hillsSvg(): string {
  const c = new LayerCanvas(layer('hills'), true);
  const seed = 37;
  const ground = (t: number) => -0.31 + 0.036 * Math.sin(Math.PI * 2 * (2 * t + 0.15)) + 0.02 * Math.sin(Math.PI * 2 * (5 * t + 0.4)) + 0.028 * fbm1(t, 13, 3, seed);
  const pts: Pt[] = [];
  for (let x = c.tMin; x <= c.tMax; x += 2 / c.W) pts.push([c.X(x), c.Y(ground(x))]);
  const sil = polyD([...pts, [pts[pts.length - 1][0], c.H + 40], [pts[0][0], c.H + 40]]);
  const defs =
    organicFilter('org', c.region, 377, 0.02, 4) +
    paintFilter('paint', c.region, 379, 0.12, 0.06) +
    linearV('body', [[0, '#3a5a57'], [1, '#2c4442']], c.Y(-0.28), c.Y(-0.5)) +
    linearV('mist', [[0, '#cfd6cf', 0], [0.55, '#c8d2cd', 0.5], [1, '#c3cfcb', 0.75]], c.Y(-0.36), c.Y(-0.56));
  const haze = forestRow(c, seed + 5, (t) => ground(t) + 0.04 + 0.02 * fbm1(t, 6, 2, seed + 3), { spacing: 0.02, hMin: 0.03, hMax: 0.075, w: 0.34, sink: 0, colour: '#86a19f' });
  const back = forestRow(c, seed + 1, (t) => ground(t) + 0.016 + 0.012 * fbm1(t, 9, 2, seed + 4), { spacing: 0.016, hMin: 0.04, hMax: 0.1, w: 0.36, sink: 0.004, colour: '#557672', litEdge: '#a7b28e' });
  const front = forestRow(c, seed + 2, ground, { spacing: 0.018, hMin: 0.035, hMax: 0.08, w: 0.38, sink: 0.022, colour: '#2f4a47', litEdge: '#617c5f' });
  const body =
    '<g filter="url(#paint)">' +
    haze +
    back +
    `<g filter="url(#org)"><path d="${sil}" fill="url(#body)"/></g>` +
    front +
    `<rect x="${-c.pad}" y="${n(c.Y(-0.36))}" width="${c.W + 2 * c.pad}" height="${n(c.H - c.Y(-0.36) + 40)}" fill="url(#mist)"/>` +
    '</g>';
  return c.svg(defs, body);
}

/* ------------------------------------------------------------------------------------------------ near foreground */

function nearSvg(): string {
  const c = new LayerCanvas(layer('near'), true);
  const seed = 53;
  const r = mulberry32(seed);
  const ground = (t: number) => -0.43 + 0.018 * Math.sin(Math.PI * 2 * (t * 3 + 0.2)) + 0.012 * fbm1(t, 22, 3, seed);
  const pts: Pt[] = [];
  for (let x = c.tMin; x <= c.tMax; x += 2 / c.W) pts.push([c.X(x), c.Y(ground(x))]);
  const sil = polyD([...pts, [pts[pts.length - 1][0], c.H + 40], [pts[0][0], c.H + 40]]);

  const rockBase = '#3a4246';
  const rockLit = '#a08f7c';
  const rim = '#e7ad7c';
  const pine = '#1a302d';
  const pineLit = '#3f5b4b';

  // boulders
  const rocks = [
    { t: 0.06, w: 0.1, h: 0.075 },
    { t: 0.12, w: 0.06, h: 0.04 },
    { t: 0.31, w: 0.13, h: 0.06 },
    { t: 0.36, w: 0.05, h: 0.03 },
    { t: 0.55, w: 0.09, h: 0.05 },
    { t: 0.7, w: 0.07, h: 0.035 },
    { t: 0.9, w: 0.12, h: 0.085 },
    { t: 0.96, w: 0.06, h: 0.045 },
  ];
  let rockSvg = '';
  rocks.forEach((rk, i) => {
    const rr = mulberry32(seed * 100 + i);
    for (const t of c.copies(rk.t, 0.08)) {
      const cx = c.X(t);
      const cy = c.Y(ground(rk.t) + rk.h * 0.45);
      const shape = rockPts(cx, cy, c.L(rk.w / 2), c.L(rk.h / 2) * 1.25, rr).filter((_, k) => k % 2 === 0);
      const d = polyD(shape);
      const shift = c.L(rk.h * 0.2);
      const inner = polyD(shape.map(([x, y]) => [x + shift * 1.4, y + shift] as Pt));
      const cid = `rk${i}_${Math.round(t * 100)}`;
      rockSvg +=
        `<clipPath id="${cid}"><path d="${d}"/></clipPath>` +
        `<path d="${d}" fill="${rockLit}"/>` +
        `<g clip-path="url(#${cid})"><path d="${inner}" fill="${rockBase}"/>` +
        `<path d="${d}" fill="none" stroke="${rim}" stroke-width="${n(c.L(0.004))}" stroke-opacity="0.55" transform="translate(${n(-shift * 0.15)} ${n(-shift * 0.15)})"/>` +
        // moss on the top plane
        `<path d="${d}" fill="#6f8a4a" fill-opacity="0.6" transform="translate(${n(shift * 0.4)} ${n(-c.L(rk.h) * 1.08)})"/></g>`;
    }
  });

  // grass tufts along the ground line and at the feet of rocks
  let tufts = '';
  let tuftsLit = '';
  for (let t = 0; t < 1; t += 0.006 + r() * 0.01) {
    const size = c.L(0.02 + r() * 0.035);
    for (const tt of c.copies(t, 0.02)) {
      const rr = mulberry32(Math.floor(t * 1e6));
      const d = tuftD(c.X(tt), c.Y(ground(t)) + 2, size, rr);
      if (r() < 0.35) tuftsLit += d;
      else tufts += d;
    }
  }

  // tall framing pines (x в‰€ в€’0.84 and +0.92 at pan 0) + companions
  const tall = NEAR_TALL_PINES.map((p) => ({ t: 0.5 + p.x / c.spec.width, h: p.h, w: p.w }));
  let pinesLit = '';
  let pines = '';
  tall.forEach((p, i) => {
    for (const t of c.copies(p.t, 0.1)) {
      const rr = mulberry32(seed * 1000 + i);
      const x = c.X(t);
      const yb = c.Y(ground(p.t) - 0.01);
      const d = pineD(x, yb, c.L(p.h), c.L(p.w), rr);
      pinesLit += d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_m, a: string, b: string) => `${n(Number(a) - c.L(0.0035))} ${b}`);
      pines += d;
    }
  });
  // small shrubs
  const shrubs = forestRow(c, seed + 9, (t) => ground(t), { spacing: 0.11, hMin: 0.03, hMax: 0.08, w: 0.5, sink: 0.01, colour: '#1c2c2a', litEdge: '#465a45' });

  const defs =
    organicFilter('org', c.region, 533, 0.018, 5) +
    paintFilter('paint', c.region, 535, 0.12, 0.07) +
    linearV('gnd', [[0, '#2a3a35'], [1, '#141d1e']], c.Y(-0.4), c.Y(-0.55));
  const body =
    '<g filter="url(#paint)">' +
    shrubs +
    `<g filter="url(#org)"><path d="${sil}" fill="url(#gnd)"/>${rockSvg}</g>` +
    `<path d="${pinesLit}" fill="${pineLit}"/><path d="${pines}" fill="${pine}"/>` +
    `<path d="${tuftsLit}" fill="#4f6a43"/><path d="${tufts}" fill="#22332c"/>` +
    '</g>';
  return c.svg(defs, body);
}

/* ------------------------------------------------------------------------------------------------ cliff (feature) */

/** Feature canvas: x in feature units [в€’W/2, W/2]. */
function cliffMap(c: LayerCanvas) {
  return {
    X: (x: number) => (x / c.spec.width + 0.5) * c.W,
    Y: (y: number) => c.Y(y),
    L: (u: number) => c.L(u),
  };
}

function cliffHeight(x: number): number {
  let h = profileY(CLIFF_PROFILE, x);
  const tt = x / 2.4 + 0.5;
  h += 0.03 * (ridged1(tt, 60, 4, 71) - 0.5) + 0.012 * fbm1(tt, 22, 3, 77) + 0.006 * fbm1(tt, 400, 2, 73);
  const dx = Math.abs(x - FALLS.x);
  const notch = FALLS.lipY + 0.002 + Math.max(0, dx - 0.027) * 5.5 + Math.max(0, dx - 0.027) ** 2 * 70;
  return Math.min(h, notch);
}

function fallPolygon(m: ReturnType<typeof cliffMap>, grow = 0): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const y = FALLS.lipY + 0.004 - ((FALLS.lipY + 0.004 - FALLS.poolY) * i) / steps;
    const hw = fallHalfWidth(y) + grow;
    const wob = 0.0025 * Math.sin(i * 0.9) + 0.0015 * Math.sin(i * 2.3 + 1);
    left.push([m.X(FALLS.x - hw + wob), m.Y(y)]);
    right.push([m.X(FALLS.x + hw + wob * 0.6), m.Y(y)]);
  }
  return [...left, ...right.reverse()];
}

function cliffSvg(): string {
  const c = new LayerCanvas(layer('cliff'), false);
  const m = cliffMap(c);
  const r = mulberry32(61);
  const H = c.H + 40;
  const ridge: Pt[] = [];
  for (let px = -20; px <= c.W + 20; px += 2) {
    const x = (px / c.W - 0.5) * c.spec.width;
    ridge.push([px, m.Y(cliffHeight(x))]);
  }
  const sil = polyD([...ridge, [c.W + 20, H], [-20, H]]);
  const xAt = (px: number) => (px / c.W - 0.5) * c.spec.width;

  const C = {
    top: '#ad8d7d',
    mid: '#977f7b',
    low: '#7d7888',
    lit: '#eab88e',
    shade: '#4f4558',
    cool: '#55608a',
    gorge: '#2c2532',
    rim: '#ffe2b0',
    pine: '#2b4643',
    pineLit: '#7f8b60',
    forest: '#34504c',
    forestFar: '#4d6966',
    haze: '#c9c8d4',
    water: '#e8f4f7',
    water2: '#9cc6d6',
  };

  // crests of the massif: the summit left of the gorge and the block right of it
  const crests = CLIFF_PROFILE.filter((p, i, a) => i > 0 && i < a.length - 1 && p[1] > a[i - 1][1] && p[1] > a[i + 1][1]).map((p) => p[0]);
  const ridgeRun = (x0: number, x1: number): Pt[] => {
    const pts: Pt[] = [];
    for (let x = x0; x <= x1; x += 0.004) pts.push([m.X(x), m.Y(cliffHeight(x))]);
    return pts;
  };
  const spine = (x: number, drift: number): Pt[] => {
    const pts: Pt[] = [];
    const y0 = cliffHeight(x);
    for (let i = 0; i <= 8; i++) {
      const f = i / 8;
      pts.push([m.X(x + drift * f + (r() - 0.5) * 0.012 * Math.sin(f * 3)), m.Y(y0 - (y0 + 0.4) * f)]);
    }
    return pts;
  };
  let litFacets = '';
  let shadowFacets = '';
  crests.forEach((cx, i) => {
    const left = i === 0 ? cx - 0.95 : FALLS.x + 0.03;
    const right = i === 0 ? FALLS.x - 0.03 : cx + 0.95;
    const sp = spine(cx, 0.07 + r() * 0.05);
    litFacets += polyD([...ridgeRun(left, cx), ...sp, [m.X(left), H] as Pt]);
    shadowFacets += polyD([...sp, [m.X(right), H] as Pt, ...ridgeRun(cx, right).reverse()]);
  });

  // vertical buttress columns: subtle lit / shaded strips
  let columns = '';
  let cracks = '';
  for (let x = -0.72; x < 0.7; ) {
    const w = 0.03 + r() * 0.06;
    const xc = x + w / 2;
    if (Math.abs(xc - FALLS.x) > 0.06) {
      const top = cliffHeight(xc) - 0.006;
      const bot = -0.12 - r() * 0.18;
      const lean = (r() - 0.5) * 0.02;
      const pts: Pt[] = [
        [m.X(x), m.Y(cliffHeight(x) - 0.012)],
        [m.X(x + w), m.Y(cliffHeight(x + w) - 0.012)],
        [m.X(x + w * (0.85 + r() * 0.2) + lean), m.Y((top + bot) / 2)],
        [m.X(x + w * 0.7 + lean * 2), m.Y(bot)],
        [m.X(x + w * 0.2 + lean * 2), m.Y(bot - 0.03)],
        [m.X(x + w * 0.05 + lean), m.Y((top + bot) / 2)],
      ];
      const lit = r() < (xc < FALLS.x ? 0.55 : 0.45);
      columns += `<path d="${smoothD(pts)}" fill="${lit ? C.lit : C.shade}" fill-opacity="${n(lit ? 0.1 + r() * 0.22 : 0.08 + r() * 0.2)}"/>`;
      const cp: Pt[] = [];
      for (let j = 0; j <= 7; j++) cp.push([m.X(x + (r() - 0.5) * 0.005 + lean * (j / 7)), m.Y(cliffHeight(x) - 0.012 - (cliffHeight(x) - 0.012 - bot) * (j / 7))]);
      cracks += `<path d="${polyD(cp, false)}" fill="none" stroke="${C.gorge}" stroke-opacity="${n(0.18 + r() * 0.25)}" stroke-width="${n(1 + r() * 1.4)}"/>`;
      // rim light on the sun-side lip of each crack (sun is to the left)
      cracks += `<path d="${polyD(cp, false)}" fill="none" stroke="${C.rim}" stroke-opacity="${n(xc < FALLS.x ? 0.35 : 0.14)}" stroke-width="1.2" transform="translate(-2.5 0)"/>`;
    }
    x += w;
  }

  // ledges: broken horizontal strata with a lit top edge and a soft shadow below
  let ledges = '';  let ledgePines = '';
  for (let i = 0; i < 60; i++) {
    const y = -0.12 + r() * 0.46;
    const x0 = -0.66 + r() * 1.26;
    const len = 0.03 + r() * 0.13;
    if (cliffHeight(x0) < y + 0.025 || cliffHeight(x0 + len) < y + 0.025) continue;
    if (Math.abs(x0 + len / 2 - FALLS.x) < 0.075 + len / 2) continue;
    const tilt = (r() - 0.5) * 0.014;
    const pts: Pt[] = [];
    for (let j = 0; j <= 8; j++) pts.push([m.X(x0 + (len * j) / 8), m.Y(y + tilt * (j / 8) + 0.0015 * Math.sin(j * 1.7 + i))]);
    ledges += `<path d="${polyD(pts, false)}" fill="none" stroke="${C.shade}" stroke-opacity="0.32" stroke-width="${n(3 + r() * 4)}" stroke-linecap="round" transform="translate(0 3)"/>`;
    ledges += `<path d="${polyD(pts, false)}" fill="none" stroke="${x0 < FALLS.x ? C.rim : C.lit}" stroke-opacity="${n(0.2 + r() * 0.3)}" stroke-width="${n(1 + r() * 1.4)}" stroke-linecap="round"/>`;
    // a few small pines clinging to the ledge
    if (r() < 0.55) {
      const k = 1 + Math.floor(r() * 3);
      for (let j = 0; j < k; j++) {
        const lx = x0 + len * (0.15 + r() * 0.7);
        const ph = 0.008 + r() * 0.014;
        ledgePines += pineD(m.X(lx), m.Y(y + tilt * ((lx - x0) / len)) + 1, m.L(ph), m.L(ph * 0.42), mulberry32(i * 31 + j));
      }
    }
  }

  // the gorge: a dark recess behind and around the falling water
  const gl: Pt[] = [];
  const gr: Pt[] = [];
  for (let i = 0; i <= 30; i++) {
    const y = FALLS.lipY + 0.03 - ((FALLS.lipY + 0.03 - (FALLS.poolY - 0.01)) * i) / 30;
    const hw = fallHalfWidth(Math.min(FALLS.lipY, y)) + 0.02 + 0.014 * (i / 30) + 0.006 * noise1(i / 30, 9, 3);
    gl.push([m.X(FALLS.x - hw - 0.006 * noise1(i / 30, 7, 5)), m.Y(y)]);
    gr.push([m.X(FALLS.x + hw + 0.006 * noise1(i / 30, 7, 8)), m.Y(y)]);
  }
  const gorge = polyD([...gl, ...gr.reverse()]);

  // pines along the shoulders and flanks (lit left edge)
  let pines = '';
  let pinesLit = '';
  const shiftX = (d: string, dx: number) => d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_m, a: string, b: string) => `${n(Number(a) + dx)} ${b}`);
  const placePines = (x0: number, x1: number, spacing: number, hMin: number, hMax: number, sink: number) => {
    for (let x = x0; x < x1; x += spacing * (0.5 + r())) {
      const h = hMin + (hMax - hMin) * r();
      const yb = m.Y(cliffHeight(x) - sink);
      const d = pineD(m.X(x), yb, m.L(h), m.L(h * 0.38), mulberry32(Math.floor(x * 1e5) + 9));
      pines += d;
      pinesLit += shiftX(d, -1.8);
    }
  };
  placePines(-0.64, -0.36, 0.011, 0.02, 0.05, 0.006);
  placePines(0.3, 0.58, 0.011, 0.02, 0.048, 0.006);
  placePines(0.58, 0.85, 0.012, 0.025, 0.055, 0.01);
  placePines(-0.88, -0.64, 0.012, 0.025, 0.055, 0.01);
  placePines(0.06, 0.22, 0.03, 0.012, 0.026, 0.004);

  // valley floor: a forest band flanking the pool, a stream leaving it, mist at the base
  const poolBottom = FALLS.poolY - 0.006 - FALLS.pool.halfHeight;
  let forestBack = '';
  let forestFront = '';
  for (let x = -1.0; x < 1.0; x += 0.006 + r() * 0.008) {
    const dx = Math.abs(x - FALLS.x);
    const gy = -0.2 + 0.035 * smooth(0.12, 0.7, dx) + 0.008 * fbm1(x / 2.4 + 0.5, 40, 2, 99);
    if (dx < FALLS.pool.halfWidth + 0.03) continue;
    const h = 0.03 + r() * 0.05 * (0.6 + smooth(0.15, 0.5, dx));
    forestBack += pineD(m.X(x), m.Y(gy + 0.012), m.L(h * 1.1), m.L(h * 0.42), mulberry32(Math.floor(x * 1e5) + 3));
  }
  for (let x = -1.0; x < 1.0; x += 0.008 + r() * 0.01) {
    const dx = Math.abs(x - FALLS.x);
    const gy = poolBottom - 0.025 - 0.02 * smooth(0.05, 0.3, dx);
    // directly below the pool: short trees whose crowns stop under the pool rim and hide the outflow
    const h = dx < 0.05 ? 0.018 + r() * 0.006 : 0.025 + r() * 0.045 * (0.5 + 0.5 * smooth(0.04, 0.2, dx));
    forestFront += pineD(m.X(x), m.Y(dx < 0.05 ? poolBottom - 0.022 : gy), m.L(h), m.L(h * 0.5), mulberry32(Math.floor(x * 1e5) + 5));
  }
  // uneven top of the valley-floor forest band (no straight edge)
  const forestTop: Pt[] = [];
  for (let px = -20; px <= c.W + 20; px += 6) {
    const x = (px / c.W - 0.5) * c.spec.width;
    forestTop.push([px, m.Y(-0.205 + 0.012 * fbm1(x / 2.4 + 0.5, 30, 3, 131) + 0.006 * Math.sin(px * 0.21))]);
  }
  // only a short outflow leaves the pool; it disappears behind the trees right below the rim
  const streamPts: Pt[] = [
    [m.X(FALLS.x - 0.02), m.Y(poolBottom + 0.004)],
    [m.X(FALLS.x + 0.024), m.Y(poolBottom + 0.004)],
    [m.X(FALLS.x + 0.012), m.Y(poolBottom - 0.012)],
    [m.X(FALLS.x - 0.01), m.Y(poolBottom - 0.012)],
  ];

  // water: falling sheet with streaks, lip highlight, plunge pool, foam and spray (the shader animates over this)
  const fall = fallPolygon(m);
  let streaks = '';
  for (let i = 0; i < 26; i++) {
    const f = r() * 2 - 1;
    const y0 = FALLS.lipY - r() * 0.1;
    const y1 = FALLS.poolY + r() * 0.12;
    const pts: Pt[] = [];
    for (let j = 0; j <= 10; j++) {
      const y = y0 + ((y1 - y0) * j) / 10;
      pts.push([m.X(FALLS.x + f * fallHalfWidth(y) * 0.92), m.Y(y)]);
    }
    streaks += `<path d="${polyD(pts, false)}" fill="none" stroke="${r() < 0.5 ? C.water2 : '#ffffff'}" stroke-opacity="${n(0.35 + r() * 0.5)}" stroke-width="${n(1 + r() * 2.4)}"/>`;
  }
  const poolCy = m.Y(FALLS.poolY - 0.006);
  const poolRx = m.L(FALLS.pool.halfWidth);
  const poolRy = m.L(FALLS.pool.halfHeight);

  // angular dark rocks around the pool with a warm rim
  let poolRocks = '';
  for (const [x, w, h] of [
    [-0.165, 0.07, 0.034],
    [-0.11, 0.035, 0.018],
    [0.12, 0.05, 0.026],
    [0.175, 0.08, 0.04],
    [-0.065, 0.026, 0.011],
    [0.07, 0.022, 0.01],
  ] as const) {
    const shape = rockPts(m.X(x), m.Y(FALLS.poolY - 0.012 + h * 0.35), m.L(w / 2), m.L(h / 2), r);
    poolRocks += `<path d="${polyD(shape)}" fill="#3a3238"/><path d="${polyD(shape)}" fill="none" stroke="${C.rim}" stroke-opacity="0.3" stroke-width="2" transform="translate(-2 -2)"/>`;
  }

  const full = { x: -40, y: -40, w: c.W + 80, h: c.H + 80 };
  const defs =
    organicFilter('org', full, 611, 0.012, 12) +
    paintFilter('paint', full, 613, 0.13, 0.06) +
    blurFilter('b2', full, 2) +
    blurFilter('b8', full, 9) +
    blurFilter('b20', full, 22) +
    linearV('body', [[0, C.top], [0.5, C.mid], [1, C.low]], m.Y(0.42), m.Y(-0.2)) +
    linearV('litG', [[0, C.lit, 0.78], [0.55, C.lit, 0.42], [1, C.lit, 0.05]], m.Y(0.42), m.Y(-0.15)) +
    linearV('coolG', [[0, C.cool, 0.48], [1, C.cool, 0.6]], m.Y(0.4), m.Y(-0.15)) +
    linearV('haze', [[0, C.haze, 0], [1, C.haze, 0.85]], m.Y(-0.02), m.Y(-0.22)) +
    linearV('forestG', [[0, C.forestFar], [1, '#3e5a57']], m.Y(-0.19), m.Y(-0.4)) +
    linearV('gorgeG', [[0, '#231d27'], [0.7, C.gorge], [1, '#463c46']], m.Y(FALLS.lipY + 0.03), m.Y(FALLS.poolY)) +
    linearV('waterG', [[0, '#f6fbfc'], [0.5, C.water], [1, '#f4fafb']], m.Y(FALLS.lipY), m.Y(FALLS.poolY)) +
    linearV('streamG', [[0, '#cfe6ee'], [1, '#88b3c4']], m.Y(poolBottom), m.Y(-0.42)) +
    radial('poolG', m.X(FALLS.x), poolCy, poolRx, [[0, '#ffffff', 1], [0.35, '#e6f3f6', 1], [0.8, C.water2, 1], [1, '#7fa9bb', 1]], poolRy / poolRx) +
    radial('sunside', m.X(-0.6), m.Y(0.28), m.L(0.8), [[0, '#ffd9a8', 0.32], [1, '#ffd9a8', 0]]) +
    `<clipPath id="sil"><path d="${sil}"/></clipPath>` +
    `<clipPath id="fallclip"><path d="${polyD(fall)}"/></clipPath>`;

  // rim light on sun-facing (rising) slopes of the silhouette
  const rims: string[] = [];
  let up: Pt[] = [];
  let lo: Pt[] = [];
  for (let i = 1; i < ridge.length - 1; i++) {
    const slope = -(ridge[i + 1][1] - ridge[i - 1][1]) / (ridge[i + 1][0] - ridge[i - 1][0]);
    const w = 6 * smooth(0.1, 0.8, slope) * (Math.abs(xAt(ridge[i][0]) - FALLS.x) < 0.04 ? 0 : 1);
    if (w > 0.4) {
      up.push(ridge[i]);
      lo.push([ridge[i][0] + w * 0.6, ridge[i][1] + w]);
    } else if (up.length) {
      if (up.length > 3) rims.push(polyD([...up, ...lo.reverse()]));
      up = [];
      lo = [];
    }
  }

  const body =
    '<g filter="url(#paint)">' +
    '<g filter="url(#org)">' +
    `<path d="${sil}" fill="url(#body)"/>` +
    '<g clip-path="url(#sil)">' +
    `<rect x="0" y="0" width="${c.W}" height="${c.H}" fill="url(#sunside)"/>` +
    `<path d="${shadowFacets}" fill="url(#coolG)" filter="url(#b20)"/>` +
    `<path d="${litFacets}" fill="url(#litG)" filter="url(#b8)"/>` +
    columns +
    cracks +
    ledges +
    `<path d="${rims.join('')}" fill="${C.rim}" fill-opacity="0.85"/>` +
    `<path d="${gorge}" fill="url(#gorgeG)"/>` +
    `<path d="${gorge}" fill="none" stroke="${C.lit}" stroke-opacity="0.4" stroke-width="3" transform="translate(-3 0)"/>` +
    `<rect x="0" y="${n(m.Y(-0.02))}" width="${c.W}" height="${n(c.H - m.Y(-0.02) + 40)}" fill="url(#haze)"/>` +
    '</g></g>' +
    `<path d="${pinesLit}" fill="${C.pineLit}"/><path d="${pines}" fill="${C.pine}"/><path d="${ledgePines}" fill="${C.pine}" fill-opacity="0.9"/>` +
    // valley floor
    `<path d="${forestBack}" fill="${C.forestFar}"/>` +
    `<path d="${polyD([...forestTop, [c.W + 20, H], [-20, H]])}" fill="url(#forestG)" clip-path="url(#sil)"/>` +
    `<path d="${polyD(streamPts)}" fill="url(#streamG)"/>` +
    `<path d="${forestFront}" fill="${C.forest}"/>` +
    // water
    `<path d="${polyD(fallPolygon(m, 0.006))}" fill="#ffffff" fill-opacity="0.35" filter="url(#b2)"/>` +
    `<path d="${polyD(fall)}" fill="url(#waterG)"/>` +
    `<g clip-path="url(#fallclip)">${streaks}</g>` +
    `<ellipse cx="${n(m.X(FALLS.x))}" cy="${n(m.Y(FALLS.lipY + 0.002))}" rx="${n(m.L(FALLS.topHalfWidth * 1.1))}" ry="${n(m.L(0.006))}" fill="#ffffff" fill-opacity="0.9" filter="url(#b2)"/>` +
    `<ellipse cx="${n(m.X(FALLS.x))}" cy="${n(poolCy)}" rx="${n(poolRx)}" ry="${n(poolRy)}" fill="url(#poolG)"/>` +
    poolRocks +
    // foam where the sheet strikes the pool, and a low mist bank that swallows the pool's outflow
    `<ellipse cx="${n(m.X(FALLS.x))}" cy="${n(m.Y(FALLS.poolY - 0.002))}" rx="${n(m.L(FALLS.bottomHalfWidth * 1.6))}" ry="${n(m.L(0.008))}" fill="#ffffff" fill-opacity="0.95" filter="url(#b2)"/>` +
    `<ellipse cx="${n(m.X(FALLS.x))}" cy="${n(m.Y(poolBottom - 0.012))}" rx="${n(m.L(0.2))}" ry="${n(m.L(0.02))}" fill="#e9eef0" fill-opacity="0.6" filter="url(#b8)"/>` +
    // baked spray at the base (soft); the shader adds the animated plume
    `<ellipse cx="${n(m.X(FALLS.x))}" cy="${n(m.Y(FALLS.poolY + 0.02))}" rx="${n(m.L(0.1))}" ry="${n(m.L(0.045))}" fill="#ffffff" fill-opacity="0.5" filter="url(#b8)"/>` +
    `<ellipse cx="${n(m.X(FALLS.x))}" cy="${n(m.Y(FALLS.poolY + 0.06))}" rx="${n(m.L(0.18))}" ry="${n(m.L(0.07))}" fill="#ffffff" fill-opacity="0.22" filter="url(#b20)"/>` +
    '</g>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${c.W}" height="${c.H}" viewBox="0 0 ${c.W} ${c.H}"><defs>${defs}</defs>${body}</svg>`;
}

/** Grayscale mask of the falling sheet + plunge pool over FALLS.mask (feature coords). */
function maskSvg(): string {
  const mk = FALLS.mask;
  const sx = mk.width / (mk.x1 - mk.x0);
  const sy = mk.height / (mk.y1 - mk.y0);
  const m = { X: (x: number) => (x - mk.x0) * sx, Y: (y: number) => (mk.y1 - y) * sy, L: (u: number) => u * sx };
  const fall = fallPolygon(m as ReturnType<typeof cliffMap>);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${mk.width}" height="${mk.height}" viewBox="0 0 ${mk.width} ${mk.height}">` +
    `<defs><filter id="b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="0.7"/></filter></defs>` +
    `<rect width="${mk.width}" height="${mk.height}" fill="#000"/>` +
    `<g filter="url(#b)"><path d="${polyD(fall)}" fill="#fff"/>` +
    `<ellipse cx="${n(m.X(FALLS.x))}" cy="${n(m.Y(FALLS.poolY - 0.006))}" rx="${n(m.L(FALLS.pool.halfWidth))}" ry="${n(FALLS.pool.halfHeight * sy)}" fill="#fff"/></g>` +
    '</svg>'
  );
}

/* ------------------------------------------------------------------------------------------------ raster + encode */

async function rasterize(svg: string): Promise<{ data: Buffer; width: number; height: number }> {
  const { data, info } = await sharp(Buffer.from(svg), { limitInputPixels: false }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/**
 * Crops the middle tile from a padded render and cross-fades its last `blend` columns into the wrapped neighbour,
 * so column Wв€’1 flows into column 0 (premultiplied blend).
 */
function wrapTile(src: { data: Buffer; width: number; height: number }, pad: number, tileW: number, blend: number): Buffer {
  const { data, width, height } = src;
  const out = Buffer.alloc(tileW * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < tileW; x++) {
      const a = (y * width + x + pad) * 4;
      const o = (y * tileW + x) * 4;
      const start = tileW - blend;
      if (x < start) {
        out[o] = data[a];
        out[o + 1] = data[a + 1];
        out[o + 2] = data[a + 2];
        out[o + 3] = data[a + 3];
        continue;
      }
      const w = smooth(0, 1, (x - start + 1) / blend);
      const b = (y * width + (x - tileW) + pad) * 4;
      const aa = data[a + 3] / 255;
      const ba = data[b + 3] / 255;
      const alpha = aa * (1 - w) + ba * w;
      for (let ch = 0; ch < 3; ch++) {
        const v = alpha > 0 ? (data[a + ch] * aa * (1 - w) + data[b + ch] * ba * w) / alpha : 0;
        out[o + ch] = Math.round(v);
      }
      out[o + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

/** Fill RGB of fully transparent pixels from their nearest opaque neighbour above/below (no dark fringes). */
function bleed(buf: Buffer, w: number, h: number): void {
  for (let x = 0; x < w; x++) {
    let last = -1;
    for (let y = h - 1; y >= 0; y--) {
      const i = (y * w + x) * 4;
      if (buf[i + 3] > 8) last = i;
      else if (last >= 0) {
        buf[i] = buf[last];
        buf[i + 1] = buf[last + 1];
        buf[i + 2] = buf[last + 2];
      }
    }
  }
}

async function encode(raw: Buffer, width: number, height: number, outBase: string, opaque: boolean): Promise<void> {
  const img = () => {
    const s = sharp(raw, { raw: { width, height, channels: 4 } });
    return opaque ? s.removeAlpha() : s;
  };
  await img().avif({ quality: 55, effort: 4 }).toFile(`${outBase}.avif`);
  await img().webp({ quality: 80, alphaQuality: 90, effort: 5 }).toFile(`${outBase}.webp`);
}

async function tileLayer(name: string, spec: MountainLayerSpec, svg: string, outDir: string, opaque = false): Promise<void> {
  const pad = 320;
  const raster = await rasterize(svg);
  const tile = wrapTile(raster, pad, spec.texture[0], 160);
  if (!opaque) bleed(tile, spec.texture[0], spec.texture[1]);
  await encode(tile, spec.texture[0], spec.texture[1], path.join(outDir, name), opaque);
}

export async function generate(outDir: string): Promise<void> {
  const dir = path.resolve(outDir);
  await mkdir(dir, { recursive: true });
  const t0 = Date.now();
  const only = process.env.MOUNTAINS_ONLY?.split(',');
  const want = (k: string) => !only || only.includes(k);

  if (want('sky')) {
    await tileLayer('sky-day', layer('sky'), skySvg(false), dir, true);
    await tileLayer('sky-night', layer('sky'), skySvg(true), dir, true);
  }
  if (want('far')) await tileLayer('far', layer('far'), farSvg(), dir);
  if (want('midfar')) await tileLayer('midfar', layer('midfar'), midfarSvg(), dir);
  if (want('hills')) await tileLayer('hills', layer('hills'), hillsSvg(), dir);
  if (want('near')) await tileLayer('near', layer('near'), nearSvg(), dir);
  if (want('cliff')) {
    const spec = layer('cliff');
    const raster = await rasterize(cliffSvg());
    bleed(raster.data, raster.width, raster.height);
    await encode(raster.data, raster.width, raster.height, path.join(dir, 'cliff'), false);
    const mask = await sharp(Buffer.from(maskSvg())).greyscale();
    await mask.clone().avif({ quality: 70, effort: 4 }).toFile(path.join(dir, 'falls-mask.avif'));
    await mask.clone().webp({ lossless: true }).toFile(path.join(dir, 'falls-mask.webp'));
    void spec;
  }

  let total = 0;
  for (const f of ['sky-day', 'sky-night', 'far', 'midfar', 'cliff', 'falls-mask', 'hills', 'near']) {
    for (const ext of ['avif', 'webp']) {
      try {
        total += (await stat(path.join(dir, `${f}.${ext}`))).size;
      } catch {
        /* not generated in this run */
      }
    }
  }
  console.log(`[mountains] generated in ${((Date.now() - t0) / 1000).toFixed(1)}s, avif+webp total ${(total / 1024).toFixed(0)} KB -> ${path.relative(process.cwd(), dir)}`);
}
