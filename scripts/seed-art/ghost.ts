/**
 * The original "Kiro ghost" used across the seed art: rounded head, straight-ish sides with a slight flare,
 * a scalloped hem and two dark oval eyes. Closed eyes are thin curved lines (used for the blink variants).
 */
import { attrs, ellipse, glow, linearGradient, n, path, type ArtContext } from './svg';

export interface GhostOptions {
  /** Centre x of the body. */
  x: number;
  /** Top of the head. */
  y: number;
  /** Body width. */
  size: number;
  /** Body height as a multiple of size (default 1.3). */
  stretch?: number;
  /** Rotation in degrees around the body centre. */
  tilt?: number;
  hemWaves?: number;
  fill?: string;
  /** Colour of the side shading crescent. */
  shade?: string;
  /** Shading on the left (-1) or right (+1) side. */
  shadeSide?: -1 | 1;
  eyeColor?: string;
  /** Eye direction, each axis in [-1, 1]. */
  look?: readonly [number, number];
  /** Coloured glow behind the ghost (e.g. the Kiro purple). */
  glowColor?: string | null;
  glowOpacity?: number;
  arms?: 'none' | 'out' | 'up' | 'hold';
  opacity?: number;
}

export interface GhostGeometry {
  width: number;
  height: number;
  headRadius: number;
  /** Eye centres relative to the ghost origin (top centre). */
  eyes: readonly [readonly [number, number], readonly [number, number]];
  eyeRx: number;
  eyeRy: number;
}

export function ghostGeometry(size: number, stretch = 1.3): GhostGeometry {
  const headRadius = size / 2;
  return {
    width: size,
    height: size * stretch,
    headRadius,
    eyes: [
      [-size * 0.18, headRadius * 0.98],
      [size * 0.18, headRadius * 0.98],
    ],
    eyeRx: size * 0.068,
    eyeRy: size * 0.102,
  };
}

/** Body outline in local coordinates: origin at the top centre of the head. */
export function ghostBodyPath(size: number, stretch = 1.3, hemWaves = 4): string {
  const hw = size / 2;
  const r = hw;
  const h = size * stretch;
  const amp = size * 0.065;
  const flare = size * 0.06;
  const waves = Math.max(2, Math.round(hemWaves));
  const span = size + flare * 2;
  const seg = span / waves;
  let d = `M${n(-hw)} ${n(r)}A${n(r)} ${n(r)} 0 0 1 ${n(hw)} ${n(r)}`;
  d += `Q${n(hw)} ${n(h * 0.74)} ${n(hw + flare)} ${n(h - amp)}`;
  for (let i = 0; i < waves; i++) {
    const x0 = hw + flare - i * seg;
    const x1 = x0 - seg;
    d += `Q${n(x0 - seg / 2)} ${n(h + amp * 1.25)} ${n(x1)} ${n(h - amp)}`;
  }
  d += `Q${n(-hw)} ${n(h * 0.74)} ${n(-hw)} ${n(r)}Z`;
  return d;
}

/** Open eye: dark oval with a tiny highlight. Closed eye: thin downward-curved line. */
export function ghostEyes(
  geo: GhostGeometry,
  opts: { closed: boolean; color: string; look?: readonly [number, number]; highlight?: string },
): string {
  const [lx, ly] = opts.look ?? [0, 0];
  const dx = lx * geo.width * 0.045;
  const dy = ly * geo.width * 0.04;
  return geo.eyes
    .map(([ex, ey]) => {
      const cx = ex + dx;
      const cy = ey + dy;
      if (opts.closed) {
        const w = geo.eyeRx * 1.25;
        const d = `M${n(cx - w)} ${n(cy)}Q${n(cx)} ${n(cy + geo.eyeRy * 0.75)} ${n(cx + w)} ${n(cy)}`;
        return path(d, 'none', {
          class: 'eye-closed',
          stroke: opts.color,
          'stroke-width': Math.max(1, geo.eyeRx * 0.42),
          'stroke-linecap': 'round',
        });
      }
      const eye = ellipse(cx, cy, geo.eyeRx, geo.eyeRy, opts.color, { class: 'eye' });
      const shine = opts.highlight
        ? ellipse(cx + geo.eyeRx * 0.32, cy - geo.eyeRy * 0.42, geo.eyeRx * 0.26, geo.eyeRy * 0.2, opts.highlight, { class: 'eye-shine', opacity: 0.85 })
        : '';
      return eye + shine;
    })
    .join('');
}

function ghostArms(size: number, stretch: number, kind: GhostOptions['arms'], fill: string): string {
  if (!kind || kind === 'none') return '';
  const h = size * stretch;
  const hw = size / 2;
  const rx = size * 0.14;
  const ry = size * 0.075;
  const y = h * 0.56;
  const arm = (side: -1 | 1, angle: number, ox: number, oy: number) =>
    ellipse(side * (hw + ox), y + oy, rx, ry, fill, { transform: `rotate(${n(side * angle)} ${n(side * (hw + ox))} ${n(y + oy)})` });
  switch (kind) {
    case 'out':
      return arm(-1, 18, rx * 0.25, 0) + arm(1, 18, rx * 0.25, 0);
    case 'up':
      return arm(-1, 55, rx * 0.15, -size * 0.18) + arm(1, 55, rx * 0.15, -size * 0.18);
    case 'hold':
      return arm(-1, -20, -rx * 0.2, size * 0.12) + arm(1, -20, -rx * 0.2, size * 0.12);
  }
}

/** A complete ghost as an SVG group, placed in artwork coordinates. */
export function ghost(ctx: ArtContext, o: GhostOptions): string {
  const stretch = o.stretch ?? 1.3;
  const geo = ghostGeometry(o.size, stretch);
  const fill = o.fill ?? '#F7F4EE';
  const shade = o.shade ?? '#B9B4C8';
  const side = o.shadeSide ?? 1;
  const body = ghostBodyPath(o.size, stretch, o.hemWaves ?? 4);
  // Soft side shading: a horizontal gradient over the body, clear in the middle, tinted at one edge.
  const shading = linearGradient(
    ctx,
    [
      [0, shade, 0],
      [0.55, shade, 0],
      [1, shade, 0.55],
    ],
    side === 1 ? { x1: 0, y1: 0, x2: 1, y2: 0 } : { x1: 1, y1: 0, x2: 0, y2: 0 },
  );

  let out = '';
  if (o.glowColor) {
    out += glow(ctx, 0, geo.height * 0.48, o.size * 1.15, geo.height * 0.95, o.glowColor, o.glowOpacity ?? 0.38);
  }
  out += ghostArms(o.size, stretch, o.arms, fill);
  out += path(body, fill);
  out += path(body, shading);
  out += ghostEyes(geo, { closed: ctx.eyesClosed, color: o.eyeColor ?? '#1C1A24', look: o.look, highlight: fill });

  const cy = geo.height / 2;
  const transform = `translate(${n(o.x)} ${n(o.y)})` + (o.tilt ? ` rotate(${n(o.tilt)} 0 ${n(cy)})` : '');
  return `<g ${attrs({ class: 'ghost', transform, opacity: o.opacity ?? null })}>${out}</g>`;
}

/**
 * Standalone sprite for haunted mode (public/seed/ghost.svg): white body, transparent background,
 * viewBox 0 0 100 120, eyes are separate elements with ids `eye-l` / `eye-r` so they can be animated.
 */
export function ghostSpriteSvg(): string {
  const size = 84;
  const stretch = 1.3;
  const geo = ghostGeometry(size, stretch);
  const ox = 50;
  const oy = (120 - geo.height) / 2;
  const body = ghostBodyPath(size, stretch, 4);
  const [[lx, ly], [rx, ry]] = geo.eyes;
  const eyeStyle = 'transform-box:fill-box;transform-origin:center';
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" width="100" height="120">',
    `<g id="ghost" transform="translate(${n(ox)} ${n(oy)})">`,
    `<path id="body" d="${body}" fill="#FFFFFF"/>`,
    `<ellipse id="eye-l" cx="${n(lx)}" cy="${n(ly)}" rx="${n(geo.eyeRx)}" ry="${n(geo.eyeRy)}" fill="#16141C" style="${eyeStyle}"/>`,
    `<ellipse id="eye-r" cx="${n(rx)}" cy="${n(ry)}" rx="${n(geo.eyeRx)}" ry="${n(geo.eyeRy)}" fill="#16141C" style="${eyeStyle}"/>`,
    '</g>',
    '</svg>',
  ].join('');
}
