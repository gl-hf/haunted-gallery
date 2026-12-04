/** Reusable flat-shape motifs for the seed art (moons, candles, pumpkins, scrolls, boats, stars, crowns...). */
import type { Rng } from './prng';
import { circle, ellipse, glow, group, line, n, path, polygon, rect, type ArtContext } from './svg';

export function moon(x: number, y: number, r: number, fill: string, crater?: string, rng?: Rng): string {
  let out = circle(x, y, r, fill);
  if (crater && rng) {
    for (let i = 0; i < 5; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(0.1, 0.7) * r;
      out += circle(x + Math.cos(a) * d, y + Math.sin(a) * d, rng.range(0.05, 0.14) * r, crater, { opacity: 0.35 });
    }
  }
  return out;
}

/** Crescent: a disc with an offset disc masked out (works on any background). */
export function crescent(ctx: ArtContext, x: number, y: number, r: number, fill: string, cut: { dx: number; dy: number; scale?: number }): string {
  const id = ctx.uid('mk');
  ctx.defs.push(
    `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${ctx.width}" height="${ctx.height}">` +
      rect(0, 0, ctx.width, ctx.height, '#fff') +
      circle(x + cut.dx, y + cut.dy, r * (cut.scale ?? 0.92), '#000') +
      '</mask>',
  );
  return circle(x, y, r, fill, { mask: `url(#${id})` });
}

export function candle(
  ctx: ArtContext,
  x: number,
  baseY: number,
  h: number,
  w: number,
  c: { wax: string; waxShade: string; flame: string; core: string; glow: string; dish?: string },
): string {
  const top = baseY - h;
  let out = glow(ctx, x, top - w * 0.9, w * 5.5, w * 6.5, c.glow, 0.5);
  if (c.dish) out += ellipse(x, baseY, w * 1.25, w * 0.28, c.dish);
  out += rect(x - w / 2, top, w, h, c.wax);
  out += rect(x + w * 0.12, top, w * 0.38, h, c.waxShade, { opacity: 0.6 });
  // A drip on the lip.
  out += path(`M${n(x - w / 2)} ${n(top)}h${n(w * 0.45)}v${n(w * 0.9)}a${n(w * 0.11)} ${n(w * 0.11)} 0 0 1 ${n(-w * 0.22)} 0v${n(-w * 0.4)}a${n(w * 0.1)} ${n(w * 0.1)} 0 0 0 ${n(-w * 0.23)} 0z`, c.wax);
  out += ellipse(x, top, w / 2, w * 0.12, c.waxShade, { opacity: 0.5 });
  out += line(x, top, x, top - w * 0.28, '#2A2420', w * 0.06);
  const fh = w * 1.15;
  const fy = top - w * 0.2;
  out += path(`M${n(x)} ${n(fy - fh)}C${n(x + w * 0.42)} ${n(fy - fh * 0.45)} ${n(x + w * 0.3)} ${n(fy)} ${n(x)} ${n(fy)}C${n(x - w * 0.3)} ${n(fy)} ${n(x - w * 0.42)} ${n(fy - fh * 0.45)} ${n(x)} ${n(fy - fh)}Z`, c.flame);
  out += ellipse(x, fy - fh * 0.28, w * 0.1, fh * 0.22, c.core);
  return out;
}

export function pumpkin(
  x: number,
  baseY: number,
  r: number,
  c: { body: string; rib: string; stem: string; face?: string },
): string {
  const ry = r * 0.78;
  const cy = baseY - ry;
  let out = '';
  out += ellipse(x - r * 0.42, cy, r * 0.62, ry, c.rib);
  out += ellipse(x + r * 0.42, cy, r * 0.62, ry, c.rib);
  out += ellipse(x, cy, r * 0.62, ry * 1.02, c.body);
  out += ellipse(x - r * 0.42, cy, r * 0.36, ry * 0.92, c.body, { opacity: 0.55 });
  out += ellipse(x + r * 0.42, cy, r * 0.36, ry * 0.92, c.body, { opacity: 0.55 });
  out += path(`M${n(x - r * 0.06)} ${n(cy - ry * 0.9)}q${n(r * 0.02)} ${n(-r * 0.3)} ${n(r * 0.2)} ${n(-r * 0.42)}l${n(r * 0.06)} ${n(r * 0.08)}q${n(-r * 0.12)} ${n(r * 0.12)} ${n(-r * 0.1)} ${n(r * 0.36)}z`, c.stem);
  if (c.face) {
    const e = r * 0.16;
    out += polygon([[x - r * 0.34, cy - ry * 0.05], [x - r * 0.34 + e * 2, cy - ry * 0.05], [x - r * 0.34 + e, cy - ry * 0.05 - e * 1.4]], c.face);
    out += polygon([[x + r * 0.34, cy - ry * 0.05], [x + r * 0.34 - e * 2, cy - ry * 0.05], [x + r * 0.34 - e, cy - ry * 0.05 - e * 1.4]], c.face);
    out += path(`M${n(x - r * 0.42)} ${n(cy + ry * 0.22)}Q${n(x)} ${n(cy + ry * 0.68)} ${n(x + r * 0.42)} ${n(cy + ry * 0.22)}l${n(-r * 0.14)} ${n(r * 0.1)}l${n(-r * 0.1)} ${n(-r * 0.08)}l${n(-r * 0.12)} ${n(r * 0.12)}l${n(-r * 0.12)} ${n(-r * 0.12)}l${n(-r * 0.1)} ${n(r * 0.08)}z`, c.face);
  }
  return out;
}

/** An unrolled scroll with rolled ends and lines of "spec" text drawn as bars. */
export function scroll(
  rng: Rng,
  x: number,
  y: number,
  w: number,
  h: number,
  c: { paper: string; roll: string; ink: string; accent: string },
  opts: { checks?: boolean } = {},
): string {
  const rr = w * 0.07;
  let out = rect(x, y + rr, w, h - rr * 2, c.paper);
  out += rect(x - w * 0.04, y, w * 1.08, rr * 2, c.roll, { rx: rr });
  out += rect(x - w * 0.04, y + h - rr * 2, w * 1.08, rr * 2, c.roll, { rx: rr });
  const pad = w * 0.12;
  let ly = y + rr * 2 + h * 0.08;
  out += rect(x + pad, ly, w * 0.42, h * 0.035, c.accent, { rx: h * 0.012 });
  ly += h * 0.09;
  const lineH = h * 0.022;
  const rows = Math.max(3, Math.floor((h - rr * 4 - h * 0.2) / (lineH * 2.6)));
  for (let i = 0; i < rows; i++) {
    const indent = opts.checks ? w * 0.09 : 0;
    if (opts.checks) {
      out += rect(x + pad, ly - lineH * 0.3, lineH * 1.6, lineH * 1.6, 'none', { stroke: c.ink, 'stroke-width': lineH * 0.35, rx: lineH * 0.3 });
    }
    const len = rng.range(0.35, 0.76) * (w - pad * 2 - indent);
    out += rect(x + pad + indent, ly, len, lineH, c.ink, { rx: lineH / 2, opacity: 0.8 });
    ly += lineH * 2.6;
  }
  return out;
}

export type GlyphKind = 'braces' | 'angles' | 'slash' | 'hash' | 'brackets' | 'semicolon';

/** Code glyphs drawn as strokes so no fonts are needed at render time. */
export function glyph(kind: GlyphKind, x: number, y: number, size: number, color: string, width: number, opacity = 1): string {
  const s = size;
  const st = { stroke: color, 'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity } as const;
  const brace = (dir: 1 | -1, ox: number) =>
    path(
      `M${n(ox + dir * s * 0.12)} ${n(y - s / 2)}Q${n(ox - dir * s * 0.05)} ${n(y - s / 2)} ${n(ox - dir * s * 0.02)} ${n(y - s * 0.2)}Q${n(ox)} ${n(y)} ${n(ox - dir * s * 0.12)} ${n(y)}Q${n(ox)} ${n(y)} ${n(ox - dir * s * 0.02)} ${n(y + s * 0.2)}Q${n(ox - dir * s * 0.05)} ${n(y + s / 2)} ${n(ox + dir * s * 0.12)} ${n(y + s / 2)}`,
      'none',
      st,
    );
  switch (kind) {
    case 'braces':
      return brace(1, x - s * 0.28) + brace(-1, x + s * 0.28);
    case 'angles':
      return (
        path(`M${n(x - s * 0.18)} ${n(y - s * 0.3)}L${n(x - s * 0.45)} ${n(y)}L${n(x - s * 0.18)} ${n(y + s * 0.3)}`, 'none', st) +
        path(`M${n(x + s * 0.18)} ${n(y - s * 0.3)}L${n(x + s * 0.45)} ${n(y)}L${n(x + s * 0.18)} ${n(y + s * 0.3)}`, 'none', st) +
        path(`M${n(x + s * 0.1)} ${n(y - s * 0.38)}L${n(x - s * 0.1)} ${n(y + s * 0.38)}`, 'none', st)
      );
    case 'slash':
      return path(`M${n(x + s * 0.18)} ${n(y - s * 0.45)}L${n(x - s * 0.18)} ${n(y + s * 0.45)}`, 'none', st);
    case 'hash':
      return (
        path(`M${n(x - s * 0.1)} ${n(y - s * 0.4)}L${n(x - s * 0.2)} ${n(y + s * 0.4)}M${n(x + s * 0.2)} ${n(y - s * 0.4)}L${n(x + s * 0.1)} ${n(y + s * 0.4)}`, 'none', st) +
        path(`M${n(x - s * 0.38)} ${n(y - s * 0.14)}H${n(x + s * 0.38)}M${n(x - s * 0.42)} ${n(y + s * 0.14)}H${n(x + s * 0.34)}`, 'none', st)
      );
    case 'brackets':
      return (
        path(`M${n(x - s * 0.2)} ${n(y - s * 0.45)}H${n(x - s * 0.36)}V${n(y + s * 0.45)}H${n(x - s * 0.2)}`, 'none', st) +
        path(`M${n(x + s * 0.2)} ${n(y - s * 0.45)}H${n(x + s * 0.36)}V${n(y + s * 0.45)}H${n(x + s * 0.2)}`, 'none', st)
      );
    case 'semicolon':
      return circle(x, y - s * 0.2, width * 0.75, color, { opacity }) + path(`M${n(x)} ${n(y + s * 0.15)}q${n(s * 0.02)} ${n(s * 0.18)} ${n(-s * 0.1)} ${n(s * 0.3)}`, 'none', st);
  }
}

export function stars(rng: Rng, count: number, area: readonly [number, number, number, number], color: string, rMin: number, rMax: number): string {
  const [x0, y0, x1, y1] = area;
  let out = '';
  for (let i = 0; i < count; i++) {
    out += circle(rng.range(x0, x1), rng.range(y0, y1), rng.range(rMin, rMax), color, { opacity: Math.round(rng.range(0.35, 1) * 100) / 100 });
  }
  return out;
}

/** Four-point sparkle star. */
export function sparkle(x: number, y: number, r: number, color: string, opacity = 1): string {
  const k = r * 0.18;
  return path(`M${n(x)} ${n(y - r)}Q${n(x + k)} ${n(y - k)} ${n(x + r)} ${n(y)}Q${n(x + k)} ${n(y + k)} ${n(x)} ${n(y + r)}Q${n(x - k)} ${n(y + k)} ${n(x - r)} ${n(y)}Q${n(x - k)} ${n(y - k)} ${n(x)} ${n(y - r)}Z`, color, { opacity });
}

export function constellation(pts: ReadonlyArray<readonly [number, number]>, color: string, width: number, dot: number, edges?: ReadonlyArray<readonly [number, number]>): string {
  const links = edges ?? pts.slice(1).map((_, i) => [i, i + 1] as const);
  let out = '';
  for (const [a, b] of links) out += line(pts[a][0], pts[a][1], pts[b][0], pts[b][1], color, width, { opacity: 0.55 });
  for (const [x, y] of pts) out += circle(x, y, dot, color);
  return out;
}

/** Horizontal wavy stroke lines over a band of water. */
export function waves(rng: Rng, y0: number, y1: number, width: number, color: string, strokeW: number, rows: number, opacity = 0.6): string {
  let out = '';
  for (let i = 0; i < rows; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / rows;
    const len = rng.range(width * 0.05, width * 0.16);
    const x = rng.range(-len * 0.3, width - len * 0.7);
    const amp = strokeW * 1.6;
    const seg = len / 4;
    let d = `M${n(x)} ${n(y)}`;
    for (let k = 0; k < 4; k++) d += `q${n(seg / 2)} ${n(k % 2 ? amp : -amp)} ${n(seg)} 0`;
    out += path(d, 'none', { stroke: color, 'stroke-width': strokeW, 'stroke-linecap': 'round', opacity });
  }
  return out;
}

/** A simple hull (trapezoid with a curved keel) centred at x with the deck at y. */
export function hull(x: number, y: number, w: number, h: number, fill: string, stripe?: string): string {
  const d = `M${n(x - w / 2)} ${n(y)}H${n(x + w / 2)}L${n(x + w * 0.38)} ${n(y + h * 0.8)}Q${n(x)} ${n(y + h * 1.12)} ${n(x - w * 0.38)} ${n(y + h * 0.8)}Z`;
  let out = path(d, fill);
  if (stripe) out += path(`M${n(x - w * 0.47)} ${n(y + h * 0.18)}H${n(x + w * 0.47)}L${n(x + w * 0.455)} ${n(y + h * 0.3)}H${n(x - w * 0.455)}Z`, stripe);
  return out;
}

export function crown(x: number, baseY: number, w: number, c: { gold: string; shade: string; jewel: string }): string {
  const h = w * 0.62;
  const top = baseY - h;
  const d =
    `M${n(x - w / 2)} ${n(baseY)}L${n(x - w / 2)} ${n(top + h * 0.25)}L${n(x - w * 0.27)} ${n(top + h * 0.55)}` +
    `L${n(x)} ${n(top)}L${n(x + w * 0.27)} ${n(top + h * 0.55)}L${n(x + w / 2)} ${n(top + h * 0.25)}L${n(x + w / 2)} ${n(baseY)}Z`;
  let out = path(d, c.gold);
  out += rect(x - w / 2, baseY - h * 0.2, w, h * 0.2, c.shade);
  out += circle(x, top, w * 0.05, c.gold) + circle(x - w / 2, top + h * 0.25, w * 0.04, c.gold) + circle(x + w / 2, top + h * 0.25, w * 0.04, c.gold);
  out += circle(x, baseY - h * 0.38, w * 0.06, c.jewel);
  out += circle(x - w * 0.28, baseY - h * 0.1, w * 0.035, c.jewel) + circle(x + w * 0.28, baseY - h * 0.1, w * 0.035, c.jewel);
  return out;
}

/** Pairs of tiny eyes watching from the dark. Closed variants become short curved lines. */
export function tinyEyes(
  rng: Rng,
  count: number,
  area: readonly [number, number, number, number],
  color: string,
  closed: boolean,
  avoid?: { x: number; y: number; r: number },
): string {
  const [x0, y0, x1, y1] = area;
  let out = '';
  let placed = 0;
  let guard = 0;
  while (placed < count && guard++ < count * 20) {
    const x = rng.range(x0, x1);
    const y = rng.range(y0, y1);
    const s = rng.range(5, 16);
    const opacity = Math.round(rng.range(0.25, 0.95) * 100) / 100;
    if (avoid && Math.hypot(x - avoid.x, y - avoid.y) < avoid.r) continue;
    placed++;
    const gap = s * 1.5;
    for (const ex of [x - gap / 2, x + gap / 2]) {
      out += closed
        ? path(`M${n(ex - s * 0.5)} ${n(y)}q${n(s * 0.5)} ${n(s * 0.45)} ${n(s)} 0`, 'none', { class: 'eye-closed', stroke: color, 'stroke-width': Math.max(1, s * 0.22), 'stroke-linecap': 'round', opacity })
        : ellipse(ex, y, s * 0.32, s * 0.5, color, { class: 'eye', opacity });
    }
  }
  return out;
}

/** Small artist's mark: a mini ghost outline plus a looping signature stroke. */
export function signature(rng: Rng, x: number, y: number, scale: number, color: string): string {
  const s = scale;
  let d = `M${n(x + s * 1.1)} ${n(y + s * 0.5)}`;
  let cx = x + s * 1.1;
  for (let i = 0; i < 4; i++) {
    const w = rng.range(0.35, 0.6) * s;
    const up = rng.range(0.4, 0.8) * s;
    d += `c${n(w * 0.3)} ${n(-up)} ${n(w * 0.8)} ${n(-up)} ${n(w * 0.55)} 0s${n(w * 0.2)} ${n(up * 0.5)} ${n(w * 0.45)} 0`;
    cx += w;
  }
  d += `L${n(cx + s * 0.9)} ${n(y + s * 0.42)}`;
  const g = `M${n(x - s * 0.35)} ${n(y + s * 0.6)}V${n(y)}a${n(s * 0.35)} ${n(s * 0.35)} 0 0 1 ${n(s * 0.7)} 0V${n(y + s * 0.6)}l${n(-s * 0.175)} ${n(-s * 0.1)}l${n(-s * 0.175)} ${n(s * 0.1)}l${n(-s * 0.175)} ${n(-s * 0.1)}z`;
  return group(
    path(g, 'none', { stroke: color, 'stroke-width': s * 0.08, 'stroke-linejoin': 'round' }) +
      circle(x - s * 0.12, y + s * 0.02, s * 0.05, color) +
      circle(x + s * 0.12, y + s * 0.02, s * 0.05, color) +
      path(d, 'none', { stroke: color, 'stroke-width': s * 0.07, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }),
    { class: 'signature', opacity: 0.72 },
  );
}
