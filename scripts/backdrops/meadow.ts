/**
 * Meadow backdrop art: procedural, seeded SVG → sharp → AVIF + WebP in public/backdrops/meadow/.
 *
 *   npx tsx -e "import('./scripts/backdrops/meadow.ts').then(m=>m.generate('public/backdrops/meadow'))"
 *
 * Layers tile horizontally: ridge lines are sums of sines with whole cycles per tile plus periodic value noise, every
 * tiled layer is drawn three tiles wide (`<use>` copies at −W, 0, +W) and the middle tile is cropped, so blurs and
 * elements that cross the tile edge wrap seamlessly. Grain is added in the shader (keeps AVIF small and crisp).
 * Sizes and placement come from src/backdrop/scenes/meadow/config.ts (shared with the scene).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { createRng, type Rng } from '../seed-art/prng';
import {
  ATLAS,
  FEATURE,
  SKY,
  featureTexHeight,
  layerById,
  texHeight,
  tileWidth,
  type LayerSpec,
} from '../../src/backdrop/scenes/meadow/config';

const SEED = 'kiroween-meadow-2026';
const TAU = Math.PI * 2;
const n1 = (v: number) => (Math.round(v * 10) / 10).toString();

// ---------------------------------------------------------------------------------------------------------------
// periodic noise

/** 1D value noise, periodic over t ∈ [0, 1), `cells` lattice points per period. Returns 0..1. */
function noise1(rng: Rng, cells: number): (t: number) => number {
  const v = Array.from({ length: cells }, () => rng.next());
  return (t) => {
    const x = (t - Math.floor(t)) * cells;
    const i = Math.floor(x);
    const f = x - i;
    const s = f * f * (3 - 2 * f);
    return v[i % cells] * (1 - s) + v[(i + 1) % cells] * s;
  };
}

/** periodic fbm, roughly −0.5..0.5 */
function fbm1(rng: Rng, cells: number, octaves: number): (t: number) => number {
  const ns = Array.from({ length: octaves }, (_, k) => noise1(rng, cells << k));
  let norm = 0;
  for (let k = 0; k < octaves; k++) norm += 0.5 ** k;
  return (t) => {
    let s = 0;
    for (let k = 0; k < octaves; k++) s += (ns[k](t) - 0.5) * 0.5 ** k;
    return s / norm;
  };
}

/** 2D value noise, periodic in t (x), plain in v (y ∈ 0..1). Returns 0..1. */
function noise2(rng: Rng, cx: number, cy: number): (t: number, v: number) => number {
  const g = Array.from({ length: cx * (cy + 1) }, () => rng.next());
  const at = (i: number, j: number) => g[(((i % cx) + cx) % cx) + Math.min(cy, Math.max(0, j)) * cx];
  return (t, v) => {
    const x = (t - Math.floor(t)) * cx;
    const y = Math.min(0.9999, Math.max(0, v)) * cy;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(i, j) * (1 - sx) + at(i + 1, j) * sx;
    const b = at(i, j + 1) * (1 - sx) + at(i + 1, j + 1) * sx;
    return a * (1 - sy) + b * sy;
  };
}

const sines = (t: number, terms: readonly (readonly [number, number, number])[]) =>
  terms.reduce((s, [amp, cycles, phase]) => s + amp * Math.sin(TAU * cycles * t + phase), 0);

// ---------------------------------------------------------------------------------------------------------------
// SVG helpers

interface Canvas {
  W: number;
  H: number;
  /** extra margin rendered on both sides (cropped away) */
  M: number;
  /** scene y of the top / bottom texel rows and px per scene unit */
  y0: number;
  y1: number;
  ppu: number;
}

const layerCanvas = (l: LayerSpec): Canvas => ({ W: l.texWidth, H: texHeight(l), M: 96, y0: l.y0, y1: l.y1, ppu: l.texWidth / tileWidth(l) });

/** scene y → px row */
const Y = (c: Canvas, y: number) => ((c.y1 - y) / (c.y1 - c.y0)) * c.H;

const doc = (c: Canvas, defs: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${c.W + 2 * c.M}" height="${c.H}" viewBox="${-c.M} 0 ${c.W + 2 * c.M} ${c.H}"><defs><clipPath id="tile"><rect x="0" y="-20" width="${c.W}" height="${c.H + 40}"/></clipPath>${defs}</defs>${body}</svg>`;

/** three copies of a defs group: the cropped middle tile is seamless */
const tiled = (c: Canvas, id: string) =>
  `<use href="#${id}" xlink:href="#${id}" x="${-c.W}"/><use href="#${id}" xlink:href="#${id}"/><use href="#${id}" xlink:href="#${id}" x="${c.W}"/>`;

/** vertical gradient in user space; stops are [scene y, colour, opacity?] from top to bottom */
function vgrad(c: Canvas, id: string, stops: readonly (readonly [number, string, number?])[]): string {
  const top = Y(c, stops[0][0]);
  const bottom = Y(c, stops[stops.length - 1][0]);
  const s = stops
    .map(([y, col, op]) => `<stop offset="${((Y(c, y) - top) / (bottom - top)).toFixed(4)}" stop-color="${col}" stop-opacity="${op ?? 1}"/>`)
    .join('');
  return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${n1(top)}" x2="0" y2="${n1(bottom)}">${s}</linearGradient>`;
}

const blur = (id: string, sd: number) =>
  `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${sd}"/></filter>`;

/**
 * Closed silhouette under a ridge (scene y as a function of tile fraction t). It spans half a tile beyond both edges:
 * the opaque fills of neighbouring copies overlap identically, and clip paths built from it keep dabs that cross the
 * tile edge whole (each copy draws its own overflow), so the cropped tile wraps without a seam.
 */
function ridgeClip(c: Canvas, ridge: (t: number) => number, step = 3, bottom = c.H + 4): string {
  const from = -c.W / 2;
  const to = c.W * 1.5;
  let d = `M ${from} ${bottom}`;
  for (let x = from; x <= to; x += step) d += ` L ${n1(x)} ${n1(Y(c, ridge(x / c.W)))}`;
  return `${d} L ${to} ${bottom} Z`;
}

/**
 * The fill itself covers exactly one tile [0, W]: copies meet on a pixel boundary, and a copy's fill never paints over
 * the neighbouring copy's details.
 */
function ridgePath(c: Canvas, ridge: (t: number) => number, step = 3, bottom = c.H + 4): string {
  const n = Math.round(c.W / step);
  let d = `M 0 ${bottom}`;
  for (let i = 0; i <= n; i++) d += ` L ${n1((i / n) * c.W)} ${n1(Y(c, ridge(i / n)))}`;
  return `${d} L ${c.W} ${bottom} Z`;
}

/** open ridge line, a bit wider than the tile; draw it inside `inTile()` so copies meet on a pixel boundary */
function ridgeLine(c: Canvas, ridge: (t: number) => number, dy = 0, step = 3): string {
  let d = '';
  for (let x = -40; x <= c.W + 40; x += step) d += `${d ? ' L' : 'M'} ${n1(x)} ${n1(Y(c, ridge(x / c.W)) + dy)}`;
  return d;
}

/** clips translucent content (strokes, blurred lines) to exactly one tile, see `ridgeLine` */
const inTile = (content: string) => `<g clip-path="url(#tile)">${content}</g>`;

/**
 * Tiles each part separately, in order: all copies of part 0, then all copies of part 1, … so a copy's opaque fill
 * never paints over the neighbouring copy's details that cross the tile edge.
 */
function layered(c: Canvas, defs: string, parts: string[]): string {
  const groups = parts.map((p, i) => `<g id="p${i}">${p}</g>`).join('');
  return doc(c, defs + groups, parts.map((_, i) => tiled(c, `p${i}`)).join(''));
}

// ---------------------------------------------------------------------------------------------------------------
// output

async function emit(outDir: string, name: string, svg: string, c: { W: number; H: number; M: number }, alpha: boolean, q = { avif: 55, webp: 80 }) {
  const png = await sharp(Buffer.from(svg), { limitInputPixels: false })
    .extract({ left: c.M, top: 0, width: c.W, height: c.H })
    .png()
    .toBuffer();
  const base = alpha ? sharp(png) : sharp(png).removeAlpha();
  await base.clone().avif({ quality: q.avif, effort: 4 }).toFile(path.join(outDir, `${name}.avif`));
  await base.clone().webp({ quality: q.webp, alphaQuality: 90, effort: 5 }).toFile(path.join(outDir, `${name}.webp`));
}

// ---------------------------------------------------------------------------------------------------------------
// sky

function skyCanvas(): Canvas {
  return { W: SKY.texWidth, H: SKY.texHeight, M: 64, y0: SKY.y0, y1: SKY.y1, ppu: SKY.texWidth / tileWidth(SKY) };
}

function skyDay(rng: Rng): string {
  const c = skyCanvas();
  const defs =
    vgrad(c, 'g', [
      [SKY.y1, '#79b6dc'],
      [0.4, '#93c9e6'],
      [0.24, '#b4dcea'],
      [0.12, '#d8ebe0'],
      [0.05, '#f1edd2'],
      [-0.02, '#fbecc8'],
      [SKY.y0, '#fae3bb'],
    ]) + blur('b', 6);
  // long soft streaks of light haze, tiled
  let streaks = '';
  for (let i = 0; i < 9; i++) {
    const x = rng.range(0, c.W);
    const y = Y(c, rng.range(0.02, 0.3));
    streaks += `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rng.range(120, 360))}" ry="${n1(rng.range(3, 9))}" fill="#fffaf0" opacity="${rng.range(0.18, 0.4).toFixed(2)}"/>`;
  }
  const body = `<rect x="${-c.M}" y="0" width="${c.W + 2 * c.M}" height="${c.H}" fill="url(#g)"/><g filter="url(#b)">${tiled(c, 's')}</g>`;
  return doc(c, `${defs}<g id="s">${streaks}</g>`, body);
}

function skyNight(rng: Rng): string {
  const c = skyCanvas();
  const defs =
    vgrad(c, 'g', [
      [SKY.y1, '#0a1430'],
      [0.36, '#11214a'],
      [0.2, '#1c3460'],
      [0.08, '#2a4775'],
      [0.0, '#375883'],
      [SKY.y0, '#2a4468'],
    ]) + blur('b', 14);
  // faint milky band, periodic across the tile
  let band = '';
  for (let i = 0; i < 70; i++) {
    const t = rng.next();
    const y = 0.27 + 0.11 * Math.sin(TAU * t + 0.6) + rng.range(-0.04, 0.04);
    band += `<ellipse cx="${n1(t * c.W)}" cy="${n1(Y(c, y))}" rx="${n1(rng.range(20, 60))}" ry="${n1(rng.range(8, 22))}" fill="${rng.pick(['#8c9bd2', '#a7a3d8', '#7f9ccc'])}" opacity="${rng.range(0.05, 0.12).toFixed(3)}"/>`;
  }
  const body = `<rect x="${-c.M}" y="0" width="${c.W + 2 * c.M}" height="${c.H}" fill="url(#g)"/><g filter="url(#b)">${tiled(c, 'm')}</g>`;
  return doc(c, `${defs}<g id="m">${band}</g>`, body);
}

function clouds(rng: Rng): { svg: string; c: Canvas } {
  const cl = SKY.clouds;
  const c: Canvas = { W: cl.texWidth, H: cl.texHeight, M: 64, y0: cl.y0, y1: cl.y1, ppu: cl.texWidth / tileWidth(cl) };
  let defs = blur('soft', 1.4);
  let g = '';
  // [x (tile fraction), base y (scene), width, height (scene units)]
  const list: [number, number, number, number][] = [
    [0.06, 0.15, 0.62, 0.13],
    [0.27, 0.3, 0.34, 0.07],
    [0.45, 0.12, 0.85, 0.17],
    [0.7, 0.24, 0.42, 0.09],
    [0.86, 0.34, 0.3, 0.07],
  ];
  list.forEach(([t, yb, w, h], k) => {
    const x0 = t * c.W;
    const wp = w * c.ppu;
    const hp = h * c.ppu;
    const by = Y(c, yb);
    const circles: [number, number, number][] = [];
    const n = Math.max(6, Math.round(wp / 20));
    for (let i = 0; i < n; i++) {
      const u = 0.06 + 0.88 * (i / (n - 1));
      const prof = Math.sin(Math.PI * u) ** 0.8; // taller in the middle
      const r = hp * (0.26 + 0.36 * prof) * rng.range(0.85, 1.12);
      circles.push([x0 + u * wp, by - r * 0.45 - hp * 0.1 * prof, r]);
    }
    // a second row of billows on top
    for (let i = 0; i < Math.round(n * 0.6); i++) {
      const u = rng.range(0.18, 0.82);
      const prof = Math.sin(Math.PI * u);
      const r = hp * (0.24 + 0.3 * prof) * rng.range(0.8, 1.1);
      circles.push([x0 + u * wp, by - hp * (0.4 + 0.38 * prof) - r * 0.15, r]);
    }
    // flat base so the bottom row never shows gaps
    const baseRect = (k2: number) =>
      `<rect x="${n1(x0 + wp * 0.14)}" y="${n1(by - hp * 0.26 * k2)}" width="${n1(wp * 0.72)}" height="${n1(hp * 0.3)}" rx="${n1(hp * 0.15)}"/>`;
    const clip = `cl${k}`;
    defs += `<clipPath id="${clip}"><rect x="${n1(x0 - wp)}" y="0" width="${n1(wp * 3)}" height="${n1(by)}"/></clipPath>`;
    defs += `<linearGradient id="cg${k}" gradientUnits="userSpaceOnUse" x1="0" y1="${n1(by - hp * 1.2)}" x2="0" y2="${n1(by)}"><stop offset="0" stop-color="#ffffff"/><stop offset="0.55" stop-color="#fbf8f2"/><stop offset="1" stop-color="#dfe3ea"/></linearGradient>`;
    const shade = circles.map(([x, y, r]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}"/>`).join('');
    const lit = circles.map(([x, y, r]) => `<circle cx="${n1(x + r * 0.08)}" cy="${n1(y - r * 0.16)}" r="${n1(r * 0.86)}"/>`).join('');
    const hi = circles
      .filter((_, i) => i % 2 === 0)
      .map(([x, y, r]) => `<circle cx="${n1(x + r * 0.18)}" cy="${n1(y - r * 0.38)}" r="${n1(r * 0.45)}"/>`)
      .join('');
    // clip first (flat bottom), then blur, so the base edge is soft too
    g += `<g filter="url(#soft)"><g clip-path="url(#${clip})"><g fill="#d9e3ef">${baseRect(1)}${shade}</g><g fill="url(#cg${k})">${baseRect(1.25)}${lit}</g><g fill="#ffffff" opacity="0.35">${hi}</g></g></g>`;
  });
  return { svg: doc(c, `${defs}<g id="c">${g}</g>`, tiled(c, 'c')), c };
}

// ---------------------------------------------------------------------------------------------------------------
// land layers

function farHills(rng: Rng): { svg: string; c: Canvas } {
  const c = layerCanvas(layerById('far'));
  const fa = fbm1(rng, 8, 4);
  const fb = fbm1(rng, 10, 4);
  const fine = fbm1(rng, 160, 2);
  const A = (t: number) => 0.07 + sines(t, [[0.03, 1, 0.8], [0.018, 3, 2.0], [0.007, 7, 1.0]]) + 0.025 * fa(t);
  const B = (t: number) => 0.012 + sines(t, [[0.02, 2, 1.7], [0.011, 5, 0.4]]) + 0.016 * fb(t) + 0.003 * fine(t);
  const defs =
    vgrad(c, 'ga', [[0.14, '#b2c6d8'], [0.04, '#c3d3de'], [-0.06, '#dce4e3'], [c.y0, '#e3e8e2']]) +
    vgrad(c, 'gb', [[0.06, '#b2cbb3'], [0.0, '#bed3bd'], [-0.08, '#d6e1d2'], [c.y0, '#e0e7dc']]) +
    `<clipPath id="ca"><path d="${ridgeClip(c, A)}"/></clipPath><clipPath id="cb"><path d="${ridgeClip(c, B)}"/></clipPath>` +
    blur('b', 4);
  // soft lighter dabs inside the ranges (painted light on the slopes)
  let dabsA = '';
  let dabsB = '';
  for (let i = 0; i < 40; i++) {
    const t = rng.next();
    dabsA += `<ellipse cx="${n1(t * c.W)}" cy="${n1(Y(c, A(t)) + rng.range(6, 30))}" rx="${n1(rng.range(30, 110))}" ry="${n1(rng.range(5, 12))}" fill="#e2eaee" opacity="${rng.range(0.2, 0.4).toFixed(2)}"/>`;
    const u = rng.next();
    dabsB += `<ellipse cx="${n1(u * c.W)}" cy="${n1(Y(c, B(u)) + rng.range(5, 26))}" rx="${n1(rng.range(30, 100))}" ry="${n1(rng.range(4, 10))}" fill="${rng.pick(['#e0e9d6', '#a6c1a8'])}" opacity="${rng.range(0.2, 0.4).toFixed(2)}"/>`;
  }
  return {
    svg: layered(c, defs, [
      `<path d="${ridgePath(c, A)}" fill="url(#ga)"/>`,
      `<g clip-path="url(#ca)"><g filter="url(#b)">${dabsA}</g>${inTile(`<path d="${ridgeLine(c, A, 1.2)}" fill="none" stroke="#f1f3ec" stroke-width="2" opacity="0.4"/>`)}</g>`,
      `<path d="${ridgePath(c, B)}" fill="url(#gb)"/>`,
      `<g clip-path="url(#cb)"><g filter="url(#b)">${dabsB}</g>${inTile(`<path d="${ridgeLine(c, B, 1.2)}" fill="none" stroke="#eef2df" stroke-width="1.6" opacity="0.38"/>`)}</g>`,
    ]),
    c,
  };
}

/** hedgerow: small dark blobs along a curve */
function hedge(c: Canvas, rng: Rng, curve: (t: number) => number, from: number, to: number, cols: readonly string[], size: number): string {
  let s = '';
  for (let x = from; x < to; x += rng.range(size * 0.9, size * 1.8)) {
    const y = Y(c, curve(x / c.W));
    s += `<circle cx="${n1(x)}" cy="${n1(y - size * 0.4)}" r="${n1(size * rng.range(0.6, 1.1))}" fill="${rng.pick(cols)}"/>`;
    if (rng.chance(0.08)) s += `<circle cx="${n1(x)}" cy="${n1(y - size * 1.6)}" r="${n1(size * rng.range(1.4, 2))}" fill="${cols[0]}"/>`; // a hedge tree
  }
  return s;
}

function midHills(rng: Rng): { svg: string; c: Canvas } {
  const c = layerCanvas(layerById('mid'));
  const fc = fbm1(rng, 8, 4);
  const fd = fbm1(rng, 10, 4);
  const C = (t: number) => -0.012 + sines(t, [[0.026, 2, 0.3], [0.014, 3, 2.1], [0.005, 6, 0.2]]) + 0.014 * fc(t);
  const D = (t: number) => -0.075 + sines(t, [[0.024, 2, 2.4], [0.012, 4, 0.7], [0.004, 9, 1.9]]) + 0.012 * fd(t);
  const defs =
    vgrad(c, 'gc', [[0.04, '#a4c495'], [-0.04, '#b0ca9b'], [-0.12, '#c3d5ad'], [c.y0, '#c9d8b0']]) +
    vgrad(c, 'gd', [[-0.03, '#93ba7e'], [-0.1, '#9ec185'], [-0.16, '#aec98e'], [c.y0, '#b4cc92']]) +
    `<clipPath id="cc"><path d="${ridgeClip(c, C)}"/></clipPath><clipPath id="cd"><path d="${ridgeClip(c, D)}"/></clipPath>` +
    blur('b', 3);
  const fields = (R: (t: number) => number, depths: number[], fills: string[], hedgeCols: string[], hs: number) => {
    let s = '';
    let prev: ((t: number) => number) | null = null;
    depths.forEach((d, i) => {
      const ph = rng.range(0, TAU);
      const cur = (t: number) => R(t) - d - 0.008 * Math.sin(TAU * t * 2 + ph);
      if (prev) {
        const top = prev;
        // exactly one tile wide: translucent fills must not overlap their copies
        const n = Math.round(c.W / 6);
        let p = '';
        for (let k = 0; k <= n; k++) p += `${p ? ' L' : 'M'} ${n1((k / n) * c.W)} ${n1(Y(c, top(k / n)))}`;
        for (let k = n; k >= 0; k--) p += ` L ${n1((k / n) * c.W)} ${n1(Y(c, cur(k / n)))}`;
        s += `<path d="${p} Z" fill="${fills[i % fills.length]}" opacity="0.5"/>`;
      }
      s += hedge(c, rng, cur, 0, c.W, hedgeCols, hs);
      prev = cur;
    });
    return s;
  };
  return {
    svg: layered(c, defs, [
      `<path d="${ridgePath(c, C)}" fill="url(#gc)"/>`,
      `<g clip-path="url(#cc)">${fields(C, [0.02, 0.045, 0.075, 0.11], ['#bccb8f', '#a1c08c', '#c6cf98'], ['#86a476', '#8eab7c'], 2.4)}` +
        `${inTile(`<path d="${ridgeLine(c, C, 1)}" fill="none" stroke="#e8efc8" stroke-width="1.8" opacity="0.6"/>`)}</g>`,
      `<path d="${ridgePath(c, D)}" fill="url(#gd)"/>`,
      `<g clip-path="url(#cd)">${fields(D, [0.018, 0.042, 0.075], ['#b5c784', '#8fb578', '#c2cb8a'], ['#6f9461', '#779b66'], 3)}` +
        `${inTile(`<path d="${ridgeLine(c, D, 1)}" fill="none" stroke="#e4edbd" stroke-width="2" opacity="0.6"/>`)}</g>`,
    ]),
    c,
  };
}

/** the once-per-turn hill with the lone tree, the farmhouse and a stone wall (not tiled) */
function featureHill(rng: Rng): { svg: string; c: Canvas } {
  const W = FEATURE.texWidth;
  const c: Canvas = { W, H: featureTexHeight(), M: 0, y0: FEATURE.y0, y1: FEATURE.y1, ppu: W / FEATURE.width };
  const fn = fbm1(rng, 6, 3);
  // u ∈ [−1, 1] across the quad; crest slightly right of centre
  const hill = (u: number) => {
    const s = 0.5 + 0.5 * Math.cos(Math.PI * Math.max(-1, Math.min(1, (u - 0.12) / (u < 0.12 ? 1.12 : 0.88))));
    return -0.215 + 0.235 * s ** 1.25 + 0.006 * fn((u + 1) / 4) * s;
  };
  const X = (u: number) => ((u + 1) / 2) * W;
  const U = (x: number) => (x / W) * 2 - 1;
  const H = (u: number) => Y(c, hill(u));
  let outline = `M 0 ${c.H + 2}`;
  for (let x = 0; x <= W; x += 3) outline += ` L ${x} ${n1(H(U(x)))}`;
  outline += ` L ${W} ${c.H + 2} Z`;
  let line = '';
  for (let x = 0; x <= W; x += 3) line += `${line ? ' L' : 'M'} ${x} ${n1(H(U(x)) + 1.2)}`;
  const px = c.ppu / 1000; // px per milli-unit

  let defs =
    vgrad(c, 'gh', [[0.03, '#97bf80'], [-0.06, '#9fc386'], [-0.14, '#acc98e'], [c.y0, '#b0cb91']]) +
    `<clipPath id="ch"><path d="${outline}"/></clipPath>` +
    blur('b', 3) +
    blur('sh', 4);
  // fields: sunny patch on the crest, a darker one down the left flank
  let fields = '';
  const band = (ua: number, ub: number, d0: number, d1: number, fill: string, op: number) => {
    let p = '';
    for (let u = ua; u <= ub; u += 0.01) p += `${p ? ' L' : 'M'} ${n1(X(u))} ${n1(Y(c, hill(u) - d0))}`;
    // the band narrows to nothing at both ends (no square field corners)
    for (let u = ub; u >= ua; u -= 0.01) {
      const env = Math.sin(Math.PI * Math.min(1, Math.max(0, (u - ua) / (ub - ua)))) ** 0.6;
      p += ` L ${n1(X(u))} ${n1(Y(c, hill(u) - d0 - (d1 - d0) * env - 0.006 * Math.sin(u * 5) * env))}`;
    }
    fields += `<path d="${p} Z" fill="${fill}" opacity="${op}"/>`;
  };
  band(-0.3, 0.75, 0.0, 0.03, '#c3cd88', 0.45);
  band(-0.95, -0.2, 0.03, 0.07, '#8fb679', 0.5);
  band(0.3, 0.95, 0.045, 0.085, '#b9c784', 0.45);

  // stone walls along contours
  let walls = '';
  const wall = (ua: number, ub: number, d: number) => {
    for (let u = ua; u <= ub; u += rng.range(0.0028, 0.0042)) {
      const x = X(u);
      const y = Y(c, hill(u) - d - 0.006 * Math.sin(u * 7));
      walls += `<ellipse cx="${n1(x)}" cy="${n1(y + 1.2)}" rx="${n1(rng.range(2.4, 3.6))}" ry="${n1(rng.range(1.5, 2.2))}" fill="#8f8a7c"/>`;
      walls += `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(rng.range(2.2, 3.2))}" ry="${n1(rng.range(1.4, 2))}" fill="${rng.pick(['#cfc8b6', '#c2bba8', '#d8d1bf'])}"/>`;
    }
  };
  wall(-0.92, -0.42, 0.03);
  wall(0.32, 0.9, 0.046);
  walls += hedge(c, rng, (t) => hill(t * 2 - 1) - 0.065 - 0.008 * Math.sin(t * 9), X(-0.8), X(-0.05), ['#7c9f68', '#86a872'], 2.8);
  walls += hedge(c, rng, (t) => hill(t * 2 - 1) - 0.09, X(0.45), X(0.92), ['#7c9f68', '#86a872'], 2.8);

  // farmhouse on the left flank
  const hu = -0.36;
  const hx = X(hu);
  const hy = Y(c, hill(hu) - 0.02);
  const hw = 34 * px * 1.1;
  const wh = 14 * px * 1.1;
  const rh = 12 * px * 1.1;
  const house =
    `<ellipse cx="${n1(hx - 4)}" cy="${n1(hy + 2)}" rx="${n1(hw * 0.9)}" ry="4" fill="#5d7f4d" opacity="0.35" filter="url(#sh)"/>` +
    // two little trees behind
    `<circle cx="${n1(hx + hw * 0.7)}" cy="${n1(hy - wh - 4)}" r="${n1(9 * px)}" fill="#557c48"/><circle cx="${n1(hx + hw * 0.85)}" cy="${n1(hy - wh - 9)}" r="${n1(7 * px)}" fill="#6a8f55"/>` +
    `<circle cx="${n1(hx - hw * 0.75)}" cy="${n1(hy - wh + 1)}" r="${n1(7 * px)}" fill="#5a8049"/>` +
    // shed
    `<rect x="${n1(hx + hw * 0.5)}" y="${n1(hy - wh * 0.6)}" width="${n1(hw * 0.45)}" height="${n1(wh * 0.6)}" fill="#a98a68"/>` +
    `<path d="M ${n1(hx + hw * 0.48)} ${n1(hy - wh * 0.6)} L ${n1(hx + hw * 0.72)} ${n1(hy - wh * 0.95)} L ${n1(hx + hw * 0.97)} ${n1(hy - wh * 0.6)} Z" fill="#7b5a44"/>` +
    // walls: lit gable end (right) and shaded long side (left)
    `<rect x="${n1(hx - hw / 2)}" y="${n1(hy - wh)}" width="${n1(hw * 0.62)}" height="${n1(wh)}" fill="#ddd3c1"/>` +
    `<rect x="${n1(hx - hw / 2 + hw * 0.62)}" y="${n1(hy - wh)}" width="${n1(hw * 0.38)}" height="${n1(wh)}" fill="#f6efe1"/>` +
    // roof
    `<path d="M ${n1(hx - hw / 2 - 2)} ${n1(hy - wh)} L ${n1(hx - hw / 2 + hw * 0.18)} ${n1(hy - wh - rh)} L ${n1(hx - hw / 2 + hw * 0.81)} ${n1(hy - wh - rh)} L ${n1(hx - hw / 2 + hw * 0.62)} ${n1(hy - wh)} Z" fill="#9c4f3c"/>` +
    `<path d="M ${n1(hx - hw / 2 + hw * 0.62)} ${n1(hy - wh)} L ${n1(hx - hw / 2 + hw * 0.81)} ${n1(hy - wh - rh)} L ${n1(hx + hw / 2 + 1)} ${n1(hy - wh)} Z" fill="#f6efe1"/>` +
    `<rect x="${n1(hx - hw * 0.18)}" y="${n1(hy - wh - rh - 3)}" width="${n1(3 * px * 1.2)}" height="${n1(rh * 0.6)}" fill="#7a4434"/>` +
    // windows and door
    `<rect x="${n1(hx - hw * 0.4)}" y="${n1(hy - wh * 0.7)}" width="${n1(3.2 * px)}" height="${n1(3.6 * px)}" fill="#4a4038"/>` +
    `<rect x="${n1(hx - hw * 0.15)}" y="${n1(hy - wh * 0.7)}" width="${n1(3.2 * px)}" height="${n1(3.6 * px)}" fill="#4a4038"/>` +
    `<rect x="${n1(hx + hw * 0.26)}" y="${n1(hy - wh * 0.62)}" width="${n1(3.4 * px)}" height="${n1(wh * 0.62)}" fill="#6b4a37"/>`;

  // lone tree on the crest
  const tu = 0.2;
  const tx = X(tu);
  const ty = Y(c, hill(tu)) + 3;
  const th = 0.11 * c.ppu;
  const cw = 0.118 * c.ppu;
  let tree = `<ellipse cx="${n1(tx - cw * 0.25)}" cy="${n1(ty + 3)}" rx="${n1(cw * 0.75)}" ry="${n1(cw * 0.09)}" fill="#4d7340" opacity="0.45" filter="url(#sh)"/>`;
  // trunk + two branches
  tree += `<path d="M ${n1(tx - 4)} ${n1(ty)} C ${n1(tx - 2)} ${n1(ty - th * 0.3)} ${n1(tx - 3)} ${n1(ty - th * 0.45)} ${n1(tx - 1.5)} ${n1(ty - th * 0.62)} L ${n1(tx + 1.5)} ${n1(ty - th * 0.62)} C ${n1(tx + 2.5)} ${n1(ty - th * 0.4)} ${n1(tx + 2)} ${n1(ty - th * 0.25)} ${n1(tx + 5)} ${n1(ty)} Z" fill="#4b3a2d"/>`;
  tree += `<path d="M ${n1(tx)} ${n1(ty - th * 0.42)} Q ${n1(tx - cw * 0.2)} ${n1(ty - th * 0.5)} ${n1(tx - cw * 0.3)} ${n1(ty - th * 0.62)}" stroke="#4b3a2d" stroke-width="2.2" fill="none"/>`;
  tree += `<path d="M ${n1(tx)} ${n1(ty - th * 0.48)} Q ${n1(tx + cw * 0.2)} ${n1(ty - th * 0.55)} ${n1(tx + cw * 0.28)} ${n1(ty - th * 0.68)}" stroke="#4b3a2d" stroke-width="2" fill="none"/>`;
  const blobs: [number, number, number][] = [];
  for (let i = 0; i < 34; i++) {
    const a = rng.range(0, TAU);
    const r = Math.sqrt(rng.next());
    blobs.push([tx + Math.cos(a) * r * cw * 0.4, ty - th * 0.68 + Math.sin(a) * r * th * 0.2, rng.range(0.12, 0.19) * cw]);
  }
  tree += `<g fill="#3c5a32">${blobs.map(([x, y, r]) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}"/>`).join('')}</g>`;
  tree += `<g fill="#4f7541">${blobs.map(([x, y, r]) => `<circle cx="${n1(x + r * 0.12)}" cy="${n1(y - r * 0.22)}" r="${n1(r * 0.8)}"/>`).join('')}</g>`;
  tree += `<g fill="#6b9150">${blobs
    .filter(([x, y]) => x > tx - cw * 0.1 && y < ty - th * 0.7)
    .map(([x, y, r]) => `<circle cx="${n1(x + r * 0.3)}" cy="${n1(y - r * 0.38)}" r="${n1(r * 0.5)}"/>`)
    .join('')}</g>`;
  tree += `<g fill="#8fb064" opacity="0.8">${blobs
    .filter(([x, y]) => x > tx + cw * 0.05 && y < ty - th * 0.76)
    .map(([x, y, r]) => `<circle cx="${n1(x + r * 0.4)}" cy="${n1(y - r * 0.5)}" r="${n1(r * 0.28)}"/>`)
    .join('')}</g>`;

  // three tiny distant sheep on the right flank
  let dots = '';
  for (const u of [0.55, 0.6, 0.7]) {
    const x = X(u) + rng.range(-6, 6);
    const y = Y(c, hill(u) - rng.range(0.05, 0.09));
    dots += `<ellipse cx="${n1(x)}" cy="${n1(y + 1)}" rx="3.2" ry="1.4" fill="#6b8a58" opacity="0.6"/><ellipse cx="${n1(x)}" cy="${n1(y - 1)}" rx="3.2" ry="2.2" fill="#f3eee2"/><circle cx="${n1(x + 3)}" cy="${n1(y - 1.5)}" r="1.1" fill="#3a332e"/>`;
  }

  defs += '';
  const body =
    `<path d="${outline}" fill="url(#gh)"/>` +
    `<g clip-path="url(#ch)">${fields}<path d="${line}" fill="none" stroke="#eef0c2" stroke-width="2.2" opacity="0.65"/>${walls}${dots}</g>` +
    house +
    tree;
  return { svg: doc(c, defs, body), c };
}

function meadow(rng: Rng): { svg: string; c: Canvas } {
  const l = layerById('meadow');
  const c = layerCanvas(l);
  const fe = fbm1(rng, 12, 4);
  const tuft = fbm1(rng, 480, 2);
  const E = (t: number) => -0.13 + sines(t, [[0.011, 1, 1.0], [0.007, 3, 2.0]]) + 0.012 * fe(t);
  const Etuft = (t: number) => E(t) + 0.0028 * tuft(t);
  const top = -0.1;
  const defs =
    vgrad(c, 'gm', [
      [top, '#d3cf86'],
      [-0.16, '#c4c56f'],
      [-0.22, '#aebd5f'],
      [-0.3, '#95b354'],
      [-0.4, '#80a94f'],
      [-0.5, '#6f9a45'],
      [c.y0, '#5e893c'],
    ]) +
    `<clipPath id="cm"><path d="${ridgeClip(c, Etuft, 2)}"/></clipPath>` +
    blur('b', 6) +
    blur('b2', 2);
  const depthT = (y: number) => Math.min(1, Math.max(0, (top - 0.03 - y) / (top - 0.03 + 0.5)));
  const fn1 = noise2(rng, 18, 5);
  const fn2 = noise2(rng, 54, 12);
  const flowerNoise = (t: number, v: number) => 0.68 * fn1(t, v) + 0.32 * fn2(t, v);
  const smooth = (a: number, b: number, x: number) => {
    const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return k * k * (3 - 2 * k);
  };

  // painterly dabs: gold drifts, darker swales, sunny streaks
  let dabs = '';
  for (let i = 0; i < 170; i++) {
    const t = rng.next();
    const y = rng.range(-0.5, E(t) - 0.004);
    const d = depthT(y);
    const rx = (0.03 + 0.18 * d) * c.ppu * rng.range(0.5, 1.3);
    const col = rng.pick(['#c9b75a', '#cfbd63', '#7aa64f', '#6d9a45', '#d9d58f', '#b8c060']);
    dabs += `<ellipse cx="${n1(t * c.W)}" cy="${n1(Y(c, y))}" rx="${n1(rx)}" ry="${n1(rx * rng.range(0.07, 0.14))}" fill="${col}" opacity="${rng.range(0.2, 0.42).toFixed(2)}"/>`;
  }

  // grass strokes, bucketed by colour into a few paths
  const farCols = ['#bfc56c', '#a9bb5d', '#d6d18b', '#b4b85e'];
  const nearCols = ['#6c9541', '#5c8538', '#8db24f', '#a3bf5e', '#7ea548'];
  const buckets = new Map<string, string[]>();
  const add = (col: string, d: string) => {
    const b = buckets.get(col) ?? [];
    b.push(d);
    buckets.set(col, b);
  };
  for (let i = 0; i < 11000; i++) {
    const t = rng.next();
    const y = rng.range(-0.56, E(t) - 0.002);
    const d = depthT(y);
    const len = (0.002 + 0.014 * d ** 1.2) * c.ppu * rng.range(0.6, 1.3);
    const lean = len * rng.range(-0.1, 0.35);
    const col = d < 0.35 ? rng.pick(farCols) : rng.pick(nearCols);
    add(`${col}|${(0.6 + 1.5 * d).toFixed(1)}`, `M${n1(t * c.W)} ${n1(Y(c, y))}l${n1(lean)} ${n1(-len)}`);
  }
  let strokes = '';
  for (const [key, ds] of buckets) {
    const [col, w] = key.split('|');
    strokes += `<path d="${ds.join('')}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" fill="none" opacity="0.75"/>`;
  }

  // wildflowers in drifts
  const fcols: [string, number][] = [
    ['#fbf7ea', 0.4],
    ['#f2d15a', 0.3],
    ['#e9a6b5', 0.15],
    ['#b8a6e0', 0.15],
  ];
  const pickF = () => {
    let r = rng.next();
    for (const [col, p] of fcols) if ((r -= p) <= 0) return col;
    return fcols[0][0];
  };
  let flowers = '';
  for (let i = 0; i < 9000; i++) {
    const t = rng.next();
    const y = rng.range(-0.55, E(t) - 0.004);
    const d = depthT(y);
    // drifts with soft edges, plus a light scatter everywhere
    if (rng.next() > 0.04 + 0.8 * smooth(0.5, 0.7, flowerNoise(t, d))) continue;
    const r = (0.0009 + 0.0035 * d ** 1.3) * c.ppu * rng.range(0.7, 1.2);
    flowers += `<circle cx="${n1(t * c.W)}" cy="${n1(Y(c, y))}" r="${n1(r)}" fill="${pickF()}"/>`;
  }

  // a fringe of small blades on the top edge (the wind shader sways these)
  let fringe = '';
  for (let x = 0; x < c.W; x += rng.range(1.5, 4)) {
    const t = x / c.W;
    const y = Y(c, E(t)) + 2;
    const h = rng.range(2, 7);
    fringe += `M${n1(x - 1.2)} ${n1(y)}L${n1(x + rng.range(-0.5, 2))} ${n1(y - h)}L${n1(x + 1.2)} ${n1(y)}Z`;
  }

  return {
    svg: layered(c, defs, [
      `<path d="${ridgePath(c, Etuft, 2)}" fill="url(#gm)"/>`,
      `<g clip-path="url(#cm)"><g filter="url(#b)">${dabs}</g>${strokes}${inTile(`<g filter="url(#b2)" opacity="0.35"><path d="${ridgeLine(c, E, 4)}" stroke="#eef0b8" stroke-width="5" fill="none"/></g>`)}${flowers}</g>` +
        `<path d="${fringe}" fill="#c4c672"/>`,
    ]),
    c,
  };
}

function bank(rng: Rng): { svg: string; c: Canvas } {
  const l = layerById('bank');
  const c = layerCanvas(l);
  const ff = fbm1(rng, 10, 4);
  const F = (t: number) => -0.405 + sines(t, [[0.017, 1, 0.5], [0.01, 3, 1.3], [0.004, 7, 0.2]]) + 0.012 * ff(t);
  const defs =
    vgrad(c, 'gb', [
      [-0.36, '#73a046'],
      [-0.42, '#5f8c3c'],
      [-0.5, '#4b7934'],
      [-0.56, '#3d662d'],
      [c.y0, '#2f5426'],
    ]) +
    `<clipPath id="cb"><path d="${ridgeClip(c, F, 2)}"/></clipPath>` +
    blur('b', 7) +
    blur('b2', 1.5) +
    blur('sh', 3);

  let dabs = '';
  for (let i = 0; i < 90; i++) {
    const t = rng.next();
    const y = rng.range(-0.6, F(t) - 0.01);
    const rx = rng.range(40, 220);
    dabs += `<ellipse cx="${n1(t * c.W)}" cy="${n1(Y(c, y))}" rx="${n1(rx)}" ry="${n1(rx * rng.range(0.08, 0.16))}" fill="${rng.pick(['#86ad4d', '#4f7f3a', '#3f6c31', '#9bb85a'])}" opacity="${rng.range(0.2, 0.4).toFixed(2)}"/>`;
  }
  // inner strokes
  const buckets = new Map<string, string[]>();
  for (let i = 0; i < 5200; i++) {
    const t = rng.next();
    const y = rng.range(-0.62, F(t) - 0.003);
    const len = rng.range(0.008, 0.022) * c.ppu;
    const col = rng.pick(['#6d9a42', '#5a883a', '#8ab350', '#4a7733', '#9ebd5c']);
    const b = buckets.get(col) ?? [];
    b.push(`M${n1(t * c.W)} ${n1(Y(c, y))}q${n1(len * 0.1)} ${n1(-len * 0.5)} ${n1(len * rng.range(0, 0.35))} ${n1(-len)}`);
    buckets.set(col, b);
  }
  let strokes = '';
  for (const [col, ds] of buckets) strokes += `<path d="${ds.join('')}" stroke="${col}" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.8"/>`;

  // tall blades along the edge, in clumps
  const blade = (x: number, base: number, h: number, lean: number, w: number) =>
    `M${n1(x - w)} ${n1(base)}Q${n1(x + lean * 0.3)} ${n1(base - h * 0.6)} ${n1(x + lean)} ${n1(base - h)}Q${n1(x + lean * 0.3 + w * 0.5)} ${n1(base - h * 0.55)} ${n1(x + w)} ${n1(base)}Z`;
  const back: string[] = [];
  const mid: string[] = [];
  const front: string[] = [];
  const tips: string[] = [];
  const clumpNoise = noise1(rng, 60);
  for (let x = 0; x < c.W; x += rng.range(2, 5)) {
    const t = x / c.W;
    const base = Y(c, F(t)) + rng.range(3, 10);
    const k = clumpNoise(t);
    const h = (0.008 + 0.045 * k ** 1.6) * c.ppu * rng.range(0.5, 1.15);
    const lean = h * rng.range(-0.15, 0.4);
    const w = rng.range(1.4, 2.8);
    const bucket = rng.pick([back, mid, mid, front]);
    bucket.push(blade(x, base, h, lean, w));
    if (k > 0.65 && rng.chance(0.06)) tips.push(`<ellipse cx="${n1(x + lean)}" cy="${n1(base - h - 3)}" rx="1.6" ry="4.5" fill="#cdb46a" transform="rotate(${n1(lean * 0.8)} ${n1(x + lean)} ${n1(base - h - 3)})"/>`);
  }

  // flowers: daisies, buttercups, clover
  let flowers = '';
  for (let i = 0; i < 46; i++) {
    const t = rng.next();
    const x = t * c.W;
    const y = Y(c, rng.range(-0.58, F(t) - 0.008));
    const r = rng.range(3.5, 6.5);
    let petals = '';
    for (let p = 0; p < 7; p++) {
      const a = (p / 7) * 360 + rng.range(-8, 8);
      petals += `<ellipse cx="${n1(x)}" cy="${n1(y - r * 0.6)}" rx="${n1(r * 0.28)}" ry="${n1(r * 0.62)}" transform="rotate(${n1(a)} ${n1(x)} ${n1(y)})"/>`;
    }
    flowers += `<g fill="#fbf6ea">${petals}</g><circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r * 0.34)}" fill="#f0c43c"/>`;
  }
  for (let i = 0; i < 110; i++) {
    const t = rng.next();
    flowers += `<circle cx="${n1(t * c.W)}" cy="${n1(Y(c, rng.range(-0.6, F(t) - 0.006)))}" r="${n1(rng.range(1.8, 3.2))}" fill="${rng.pick(['#f2cf4a', '#f2cf4a', '#c9a6dc', '#f6f0e2'])}"/>`;
  }

  // two half-buried rocks
  let rocks = '';
  for (const t of [0.31, 0.78]) {
    const x = t * c.W;
    const y = Y(c, F(t) - 0.05);
    const w = rng.range(34, 52);
    const h = w * 0.5;
    rocks += `<ellipse cx="${n1(x - 6)}" cy="${n1(y + h * 0.45)}" rx="${n1(w * 0.75)}" ry="${n1(h * 0.25)}" fill="#2f4f26" opacity="0.5" filter="url(#sh)"/>`;
    rocks += `<path d="M${n1(x - w / 2)} ${n1(y + h * 0.4)}C${n1(x - w / 2)} ${n1(y - h * 0.4)} ${n1(x - w * 0.1)} ${n1(y - h * 0.7)} ${n1(x + w * 0.15)} ${n1(y - h * 0.6)}C${n1(x + w * 0.45)} ${n1(y - h * 0.5)} ${n1(x + w / 2)} ${n1(y)} ${n1(x + w / 2)} ${n1(y + h * 0.4)}Z" fill="#9b968a"/>`;
    rocks += `<path d="M${n1(x - w * 0.3)} ${n1(y - h * 0.2)}C${n1(x - w * 0.15)} ${n1(y - h * 0.55)} ${n1(x + w * 0.2)} ${n1(y - h * 0.62)} ${n1(x + w * 0.4)} ${n1(y - h * 0.3)}C${n1(x + w * 0.2)} ${n1(y - h * 0.35)} ${n1(x)} ${n1(y - h * 0.35)} ${n1(x - w * 0.3)} ${n1(y - h * 0.2)}Z" fill="#cdc6b4"/>`;
  }

  return {
    svg: layered(c, defs, [
      `<path d="${ridgePath(c, F, 2)}" fill="url(#gb)"/>`,
      `<g clip-path="url(#cb)"><g filter="url(#b)">${dabs}</g>${strokes}${inTile(`<path d="${ridgeLine(c, F, 2)}" stroke="#b5cc74" stroke-width="2.5" fill="none" opacity="0.7"/>`)}${rocks}${flowers}</g>`,
      // blades: back → front across all copies, so a neighbour's back blades never cover front blades
      `<path d="${back.join('')}" fill="#4a7a34"/>`,
      `<path d="${mid.join('')}" fill="#62903f"/>`,
      `<path d="${front.join('')}" fill="#7fa84c"/>${tips.join('')}`,
    ]),
    c,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// sheep atlas

interface Pose {
  /** leg swing in degrees: near front, near back, far front, far back */
  legs: [number, number, number, number];
  bob: number;
  head: 'level' | 'down' | 'up' | 'rest';
  chew?: number;
  earsOut?: boolean;
  lying?: boolean;
}

const WOOL = { shade: '#d8cbb0', mid: '#eee6d4', light: '#f5f1e6', hi: '#fffdf6' };
const FACE = '#2b2622';
const FACE_FAR = '#4a403b';

function sheepFrame(pose: Pose, wool: { a: number; r: number }[]): string {
  const feet = ATLAS.cell * (1 - ATLAS.feet);
  const lying = !!pose.lying;
  const bx = 122;
  const by = lying ? feet - 26 : 150 + pose.bob;
  const rx = lying ? 60 : 56;
  const ry = lying ? 27 : 32;
  let s = `<ellipse cx="${bx + 4}" cy="${feet + 1}" rx="${lying ? 74 : 60}" ry="${lying ? 9 : 7}" fill="#1d2a14" opacity="0.28" filter="url(#sh)"/>`;

  const leg = (x: number, angle: number, col: string) => {
    const top = by + ry * 0.55;
    const len = feet - top;
    return `<g transform="rotate(${n1(angle)} ${x} ${n1(top)})"><rect x="${x - 4}" y="${n1(top)}" width="8" height="${n1(len + 1)}" rx="4" fill="${col}"/><rect x="${x - 4.5}" y="${n1(top + len - 5)}" width="9" height="6" rx="2.5" fill="#1a1613"/></g>`;
  };
  if (!lying) {
    const [nf, nb, ff, fb] = pose.legs;
    s += leg(160, ff, FACE_FAR) + leg(100, fb, FACE_FAR);
    s += leg(150, nf, FACE) + leg(90, nb, FACE);
  } else {
    // tucked front hooves
    s += `<ellipse cx="160" cy="${feet - 3}" rx="9" ry="4.5" fill="${FACE}"/><ellipse cx="146" cy="${feet - 2}" rx="8" ry="4" fill="${FACE_FAR}"/>`;
  }

  // tail
  s += `<circle cx="${bx - rx - 2}" cy="${n1(by - 8)}" r="11" fill="${WOOL.shade}"/><circle cx="${bx - rx - 1}" cy="${n1(by - 10)}" r="8" fill="${WOOL.mid}"/>`;

  // wool body: shade, mid, light, highlights
  const pts = wool.map(({ a, r }) => ({ x: bx + Math.cos(a) * rx * 0.8, y: by + Math.sin(a) * ry * 0.72, r: r * (lying ? 1.02 : 1) }));
  const circles = (dx: number, dy: number, k: number, filter?: (p: { x: number; y: number }) => boolean) =>
    pts
      .filter((p) => !filter || filter(p))
      .map((p) => `<circle cx="${n1(p.x + dx)}" cy="${n1(p.y + dy * (p.r / 17))}" r="${n1(p.r * k)}"/>`)
      .join('');
  s += `<g fill="${WOOL.shade}"><ellipse cx="${bx}" cy="${n1(by)}" rx="${rx * 0.9}" ry="${ry * 0.85}"/>${circles(0, 0, 1)}</g>`;
  s += `<g fill="${WOOL.mid}"><ellipse cx="${bx + 1}" cy="${n1(by - 4)}" rx="${rx * 0.82}" ry="${ry * 0.72}"/>${circles(1, -4, 0.84, (p) => p.y < by + ry * 0.5)}</g>`;
  s += `<g fill="${WOOL.light}">${circles(2, -7, 0.62, (p) => p.y < by + ry * 0.1)}</g>`;
  s += `<g fill="${WOOL.hi}">${circles(4, -10, 0.32, (p) => p.y < by - ry * 0.3 && p.x > bx - rx * 0.6)}</g>`;

  // neck wool bridging body and head
  const headAt: Record<Pose['head'], [number, number, number]> = {
    level: [181, 134, -8],
    up: [184, 112, -24],
    down: [184, 184, 62],
    rest: [178, feet - 44, -4],
  };
  const [hx0, hy0, rot] = headAt[pose.head];
  const hx = hx0;
  const hy = hy0 + (pose.head === 'level' || pose.head === 'up' ? pose.bob * 0.6 : 0) - (pose.chew ?? 0) * 3;
  if (pose.head === 'down') {
    s += `<ellipse cx="166" cy="${n1(by + 12)}" rx="16" ry="24" transform="rotate(-28 166 ${n1(by + 12)})" fill="${WOOL.shade}"/><ellipse cx="164" cy="${n1(by + 6)}" rx="13" ry="19" transform="rotate(-28 164 ${n1(by + 6)})" fill="${WOOL.mid}"/>`;
  } else {
    s += `<circle cx="${n1((bx + rx * 0.7 + hx) / 2)}" cy="${n1((by - 6 + hy) / 2)}" r="16" fill="${WOOL.shade}"/><circle cx="${n1((bx + rx * 0.7 + hx) / 2 - 1)}" cy="${n1((by - 9 + hy) / 2)}" r="13" fill="${WOOL.mid}"/>`;
  }

  // head (local coords: snout to +x)
  const ear = pose.earsOut
    ? `<ellipse cx="-6" cy="-9" rx="13" ry="4.2" transform="rotate(-75 -6 -9)" fill="${FACE}"/><ellipse cx="-2" cy="-10" rx="11" ry="3.6" transform="rotate(-105 -2 -10)" fill="${FACE_FAR}"/>`
    : `<ellipse cx="-11" cy="-4" rx="11" ry="4.2" transform="rotate(${pose.head === 'rest' ? 20 : 28} -11 -4)" fill="${FACE}"/>`;
  const eye =
    pose.head === 'rest'
      ? `<path d="M 1 -4 q 3.5 2.5 7 0" stroke="#c9beb0" stroke-width="1.6" fill="none" stroke-linecap="round"/>`
      : `<ellipse cx="4.5" cy="-4" rx="2.8" ry="3.2" fill="#f4eee4"/><circle cx="5.4" cy="-3.6" r="1.7" fill="#120f0d"/>`;
  const chew = pose.chew ? 1.5 : 0;
  s += `<g transform="translate(${n1(hx)} ${n1(hy)}) rotate(${rot})">${ear}<ellipse cx="0" cy="0" rx="17" ry="13.5" fill="${FACE}"/><ellipse cx="13" cy="${n1(4 + chew)}" rx="10" ry="8.5" fill="${FACE}"/><ellipse cx="19" cy="${n1(3 + chew)}" rx="2" ry="1.4" fill="#4c423c"/>${eye}<circle cx="-8" cy="-11" r="7.5" fill="${WOOL.mid}"/><circle cx="-2" cy="-13" r="6.5" fill="${WOOL.light}"/><circle cx="-12" cy="-6" r="5.5" fill="${WOOL.mid}"/></g>`;
  return s;
}

function sheepAtlas(): { svg: string; c: { W: number; H: number; M: number } } {
  const rng = createRng(`${SEED}:sheep`);
  const wool: { a: number; r: number }[] = [];
  const n = 17;
  for (let i = 0; i < n; i++) wool.push({ a: (i / n) * TAU + rng.range(-0.08, 0.08), r: rng.range(14, 19) });
  const poses: Pose[] = [];
  for (let f = 0; f < 6; f++) {
    const th = (f / 6) * TAU;
    const sw = 22 * Math.sin(th);
    poses.push({ legs: [sw, -sw, -sw, sw], bob: 1.5 * Math.cos(2 * th) - 1.5, head: 'level' });
  }
  poses.push({ legs: [4, -3, -2, 3], bob: 0, head: 'down', chew: 0 });
  poses.push({ legs: [4, -3, -2, 3], bob: 0, head: 'down', chew: 1 });
  poses.push({ legs: [2, -2, -1, 2], bob: 0, head: 'level' });
  poses.push({ legs: [8, -8, 5, -6], bob: -3, head: 'up', earsOut: true });
  poses.push({ legs: [0, 0, 0, 0], bob: 0, head: 'rest', lying: true });
  const { cell, cols, rows } = ATLAS;
  const body = poses.map((p, i) => `<g transform="translate(${(i % cols) * cell} ${Math.floor(i / cols) * cell})">${sheepFrame(p, wool)}</g>`).join('');
  const W = cols * cell;
  const H = rows * cell;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${blur('sh', 3)}</defs>${body}</svg>`;
  return { svg, c: { W, H, M: 0 } };
}

// ---------------------------------------------------------------------------------------------------------------

export async function generate(outDir: string): Promise<void> {
  await fs.mkdir(outDir, { recursive: true });
  sharp.cache(false); // big SVG renders one after another: keep peak memory low
  const rng = (k: string) => createRng(`${SEED}:${k}`);
  const jobs: [string, () => { svg: string; c: { W: number; H: number; M: number } }, boolean, { avif: number; webp: number }?][] = [
    [SKY.day, () => ({ svg: skyDay(rng('sky-day')), c: skyCanvas() }), false],
    [SKY.night, () => ({ svg: skyNight(rng('sky-night')), c: skyCanvas() }), false],
    [SKY.clouds.file, () => clouds(rng('clouds')), true],
    ['hills-far', () => farHills(rng('far')), true],
    ['hills-mid', () => midHills(rng('mid')), true],
    [FEATURE.file, () => featureHill(rng('feature')), true, { avif: 62, webp: 85 }],
    ['meadow', () => meadow(rng('meadow')), true],
    ['bank', () => bank(rng('bank')), true],
    [ATLAS.file, sheepAtlas, true, { avif: 72, webp: 90 }],
  ];
  let total = 0;
  for (const [name, make, alpha, q] of jobs) {
    const { svg, c } = make();
    await emit(outDir, name, svg, c, alpha, q);
    const a = (await fs.stat(path.join(outDir, `${name}.avif`))).size;
    const w = (await fs.stat(path.join(outDir, `${name}.webp`))).size;
    total += a;
    console.log(`${name.padEnd(14)} ${c.W}×${c.H}  avif ${(a / 1024).toFixed(0)} KB  webp ${(w / 1024).toFixed(0)} KB`);
  }
  console.log(`total avif ${(total / 1024).toFixed(0)} KB`);
}
