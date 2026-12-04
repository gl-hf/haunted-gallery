/** Small SVG string helpers shared by the seed-art builders. Output is plain, deterministic markup. */
import type { Rng } from './prng';

/** Rounds to one decimal so output is compact and stable across runs. */
export function n(value: number): string {
  const r = Math.round(value * 10) / 10;
  return Object.is(r, -0) ? '0' : String(r);
}

/** Builds an attribute string, skipping null/undefined/false values. */
export function attrs(map: Record<string, string | number | null | undefined | false>): string {
  return Object.entries(map)
    .filter(([, v]) => v !== null && v !== undefined && v !== false)
    .map(([k, v]) => `${k}="${typeof v === 'number' ? n(v) : v}"`)
    .join(' ');
}

export function points(pts: ReadonlyArray<readonly [number, number]>): string {
  return pts.map(([x, y]) => `${n(x)},${n(y)}`).join(' ');
}

export function rect(x: number, y: number, w: number, h: number, fill: string, extra: Record<string, string | number | null | undefined | false> = {}): string {
  return `<rect ${attrs({ x, y, width: w, height: h, fill, ...extra })}/>`;
}

export function circle(cx: number, cy: number, r: number, fill: string, extra: Record<string, string | number | null | undefined | false> = {}): string {
  return `<circle ${attrs({ cx, cy, r, fill, ...extra })}/>`;
}

export function ellipse(cx: number, cy: number, rx: number, ry: number, fill: string, extra: Record<string, string | number | null | undefined | false> = {}): string {
  return `<ellipse ${attrs({ cx, cy, rx, ry, fill, ...extra })}/>`;
}

export function path(d: string, fill: string, extra: Record<string, string | number | null | undefined | false> = {}): string {
  return `<path ${attrs({ d, fill, ...extra })}/>`;
}

export function polygon(pts: ReadonlyArray<readonly [number, number]>, fill: string, extra: Record<string, string | number | null | undefined | false> = {}): string {
  return `<polygon ${attrs({ points: points(pts), fill, ...extra })}/>`;
}

export function line(x1: number, y1: number, x2: number, y2: number, stroke: string, width: number, extra: Record<string, string | number | null | undefined | false> = {}): string {
  return `<line ${attrs({ x1, y1, x2, y2, stroke, 'stroke-width': width, 'stroke-linecap': 'round', ...extra })}/>`;
}

/** Per-artwork drawing context. `defs` collects gradients/clip paths; `uid` keeps their ids unique within one document. */
export interface ArtContext {
  readonly width: number;
  readonly height: number;
  readonly rng: Rng;
  readonly eyesClosed: boolean;
  readonly defs: string[];
  uid(prefix: string): string;
}

export function createContext(width: number, height: number, rng: Rng, eyesClosed: boolean): ArtContext {
  const counters = new Map<string, number>();
  return {
    width,
    height,
    rng,
    eyesClosed,
    defs: [],
    uid(prefix) {
      const next = (counters.get(prefix) ?? 0) + 1;
      counters.set(prefix, next);
      return `${prefix}${next}`;
    },
  };
}

export type Stop = readonly [offset: number, color: string, opacity?: number];

function stops(list: readonly Stop[]): string {
  return list
    .map(([o, c, a]) => `<stop ${attrs({ offset: o, 'stop-color': c, 'stop-opacity': a ?? null })}/>`)
    .join('');
}

/** Registers a vertical (default) or angled linear gradient and returns its `url(#id)`. */
export function linearGradient(ctx: ArtContext, list: readonly Stop[], dir: { x1?: number; y1?: number; x2?: number; y2?: number } = {}): string {
  const id = ctx.uid('lg');
  const { x1 = 0, y1 = 0, x2 = 0, y2 = 1 } = dir;
  ctx.defs.push(`<linearGradient ${attrs({ id, x1, y1, x2, y2 })}>${stops(list)}</linearGradient>`);
  return `url(#${id})`;
}

/** Registers a radial gradient in object-bounding-box units and returns its `url(#id)`. */
export function radialGradient(ctx: ArtContext, list: readonly Stop[], at: { cx?: number; cy?: number; r?: number } = {}): string {
  const id = ctx.uid('rg');
  const { cx = 0.5, cy = 0.5, r = 0.5 } = at;
  ctx.defs.push(`<radialGradient ${attrs({ id, cx, cy, r })}>${stops(list)}</radialGradient>`);
  return `url(#${id})`;
}

/** Registers a clip path from raw shape markup and returns its `url(#id)`. */
export function clipPath(ctx: ArtContext, shape: string): string {
  const id = ctx.uid('cp');
  ctx.defs.push(`<clipPath id="${id}">${shape}</clipPath>`);
  return `url(#${id})`;
}

/** A soft round light: a radial-gradient ellipse fading to transparent. */
export function glow(ctx: ArtContext, cx: number, cy: number, rx: number, ry: number, color: string, opacity: number): string {
  const fill = radialGradient(ctx, [
    [0, color, opacity],
    [0.45, color, opacity * 0.45],
    [1, color, 0],
  ]);
  return ellipse(cx, cy, rx, ry, fill);
}

export function group(content: string, extra: Record<string, string | number | null | undefined | false> = {}): string {
  const a = attrs(extra);
  return a ? `<g ${a}>${content}</g>` : `<g>${content}</g>`;
}
