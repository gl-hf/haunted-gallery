/** Era 02 — "Kiroween 2025: Night of Specs". Deep purple, orange and black; scrolls of specs, pumpkins, moons, code glyphs. */
import { ghost } from '../ghost';
import { crescent, glyph, moon, pumpkin, scroll, stars, type GlyphKind } from '../motifs';
import { circle, ellipse, glow, group, line, linearGradient, n, path, rect, type ArtContext } from '../svg';
import type { Composition } from '../types';

const P = {
  night: '#160C29',
  deep: '#0D0718',
  plum: '#2B1650',
  violet: '#4A2A8C',
  kiro: '#7B5CFF',
  lilac: '#B9A6FF',
  orange: '#F07A2A',
  amber: '#FFB04A',
  ember: '#C9531B',
  black: '#08050E',
  paper: '#F4E9D8',
  roll: '#D8C3A0',
  ghost: '#F7F3FF',
  ghostShade: '#B8A9E6',
  eye: '#140A22',
} as const;

const pumpkinColors = { body: P.orange, rib: P.ember, stem: '#3E5B2A' };

/** Filled hill from a height function, sampled every `step` px. */
function hill(ctx: ArtContext, fn: (x: number) => number, fill: string, step = 40): string {
  let d = `M0 ${n(fn(0))}`;
  for (let x = step; x <= ctx.width; x += step) d += `L${x} ${n(fn(x))}`;
  d += `V${ctx.height}H0Z`;
  return path(d, fill);
}

export const nightOfSpecs: Record<string, Composition> = {
  'the-spec-reader': {
    orientation: 'portrait',
    signature: P.lilac,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.night], [1, P.plum]]));
      s += stars(ctx.rng, 90, [0, 0, W, 900], P.lilac, 1.2, 3.2);
      s += glow(ctx, 640, 560, 600, 600, P.amber, 0.28);
      s += moon(640, 560, 360, P.orange, P.ember, ctx.rng);
      s += glyph('braces', 210, 1010, 100, P.lilac, 7, 0.55);
      s += glyph('angles', 1080, 960, 100, P.lilac, 7, 0.55);
      s += glyph('hash', 190, 220, 70, P.lilac, 6, 0.4);
      s += hill(ctx, (x) => 1290 - 50 * Math.sin((x / W) * Math.PI * 1.6 + 0.4), P.deep);
      s += pumpkin(210, 1430, 70, { ...pumpkinColors, face: P.amber });
      s += pumpkin(1070, 1410, 92, { ...pumpkinColors, face: P.amber });
      s += ghost(ctx, { x: 640, y: 560, size: 380, stretch: 1.35, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [0, 0.75], glowColor: P.kiro, glowOpacity: 0.45, arms: 'hold' });
      s += scroll(ctx.rng, 480, 980, 320, 320, { paper: P.paper, roll: P.roll, ink: P.plum, accent: P.orange });
      s += ellipse(486, 1030, 42, 26, P.ghost) + ellipse(794, 1030, 42, 26, P.ghost);
      return s;
    },
  },

  'pumpkin-patch-protocol': {
    orientation: 'landscape',
    signature: P.lilac,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.deep], [1, P.violet]]));
      s += stars(ctx.rng, 110, [0, 0, W, 640], P.lilac, 1.2, 3);
      s += glow(ctx, 1270, 250, 340, 340, P.amber, 0.35);
      s += moon(1270, 250, 128, P.amber, P.ember, ctx.rng);
      const back = (x: number) => 720 + 38 * Math.sin((x / W) * Math.PI * 2.2 + 1);
      const front = (x: number) => 905 + 45 * Math.sin((x / W) * Math.PI * 1.3 + 2.4);
      s += hill(ctx, back, P.plum);
      for (let x = 60; x < W; x += ctx.rng.range(90, 150)) {
        s += pumpkin(x, back(x) + 26, ctx.rng.range(26, 40), { ...pumpkinColors, face: ctx.rng.chance(0.6) ? P.amber : undefined });
      }
      s += hill(ctx, front, P.black);
      for (let x = 90; x < W; x += ctx.rng.range(210, 300)) {
        s += pumpkin(x, front(x) + 70, ctx.rng.range(62, 104), { ...pumpkinColors, face: P.amber });
      }
      s += ghost(ctx, { x: 420, y: 420, size: 72, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, glowColor: P.kiro, glowOpacity: 0.4, opacity: 0.85 });
      s += ghost(ctx, { x: 1080, y: 480, size: 56, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, glowColor: P.kiro, glowOpacity: 0.4, opacity: 0.8, tilt: 8 });
      s += ghost(ctx, { x: 760, y: 270, size: 220, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [0.3, 0.7], glowColor: P.kiro, glowOpacity: 0.5, arms: 'out', tilt: -6 });
      return s;
    },
  },

  'requirements-by-moonlight': {
    orientation: 'portrait',
    signature: P.lilac,
    signatureCorner: 'bottom-left',
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.deep], [1, P.night]]));
      s += stars(ctx.rng, 70, [0, 0, W, 1380], P.lilac, 1, 2.6);
      const kinds: GlyphKind[] = ['braces', 'angles', 'slash', 'hash', 'brackets', 'semicolon'];
      const placed: Array<readonly [number, number]> = [];
      for (let i = 0; i < 60; i++) {
        const x = ctx.rng.range(60, W - 60);
        const y = ctx.rng.range(60, 1360);
        if (Math.hypot(x - 700, y - 640) < 520) continue;
        if (placed.some(([px, py]) => Math.hypot(x - px, y - py) < 150)) continue;
        placed.push([x, y]);
        s += glyph(ctx.rng.pick(kinds), x, y, ctx.rng.range(50, 96), P.lilac, 5, Math.round(ctx.rng.range(0.35, 0.8) * 100) / 100);
      }
      s += glow(ctx, 700, 640, 640, 640, P.orange, 0.22);
      s += crescent(ctx, 700, 640, 420, P.orange, { dx: 170, dy: -120, scale: 0.9 });
      s += ghost(ctx, { x: 840, y: 628, size: 230, stretch: 1.25, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [0.4, 0.7], glowColor: P.kiro, glowOpacity: 0.45, arms: 'hold' });
      s += scroll(ctx.rng, 790, 800, 120, 150, { paper: P.paper, roll: P.roll, ink: P.plum, accent: P.orange });
      s += rect(0, 1400, W, H - 1400, P.black);
      for (let i = 0; i < 7; i++) {
        const w = 300 - i * 36;
        s += rect(700 - w / 2 + ctx.rng.range(-20, 20), 1430 + i * 24, w, 6, P.orange, { opacity: 0.6 - i * 0.07, rx: 3 });
      }
      return s;
    },
  },

  'the-design-document': {
    orientation: 'portrait',
    signature: P.deep,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.orange], [1, P.ember]]));
      s += ghost(ctx, { x: 880, y: 150, size: 240, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [-0.4, 0.6] });
      s += rect(244, 324, 840, 1100, P.deep, { rx: 18, opacity: 0.3 });
      s += rect(220, 300, 840, 1100, P.night, { rx: 18 });
      s += ellipse(810, 304, 36, 22, P.ghost) + ellipse(950, 304, 36, 22, P.ghost);
      s += rect(300, 390, 380, 34, P.lilac, { rx: 8 });
      s += rect(300, 448, 520, 14, P.lilac, { rx: 7, opacity: 0.45 });
      s += rect(300, 474, 440, 14, P.lilac, { rx: 7, opacity: 0.45 });
      const box = { stroke: P.lilac, 'stroke-width': 5, rx: 14 };
      s += line(440, 710, 640, 860, P.kiro, 5) + line(840, 710, 640, 860, P.kiro, 5) + line(560, 635, 720, 635, P.kiro, 5);
      s += rect(320, 560, 240, 150, P.night, box);
      s += rect(720, 560, 240, 150, P.orange, { ...box, stroke: P.orange });
      s += rect(520, 860, 240, 150, P.night, box);
      s += ghost(ctx, { x: 840, y: 588, size: 64, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye });
      s += glyph('braces', 440, 635, 60, P.lilac, 5) + glyph('angles', 640, 935, 70, P.lilac, 5);
      for (let i = 0; i < 8; i++) {
        s += rect(300, 1100 + i * 32, ctx.rng.range(300, 680), 12, P.lilac, { rx: 6, opacity: 0.35 });
      }
      return s;
    },
  },

  'seventeen-tasks-before-dawn': {
    orientation: 'landscape',
    signature: P.paper,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.plum], [0.62, P.violet], [1, P.orange]]));
      s += stars(ctx.rng, 60, [0, 0, W, 500], P.lilac, 1, 2.6);
      s += glow(ctx, 800, 1200, 900, 420, P.amber, 0.45);
      s += circle(800, 1210, 300, P.amber, { opacity: 0.92 });
      s += rect(184, 204, 760, 840, P.deep, { rx: 20, opacity: 0.3 });
      s += rect(160, 180, 760, 840, P.paper, { rx: 20 });
      s += rect(220, 230, 300, 30, P.orange, { rx: 8 });
      for (let i = 0; i < 7; i++) {
        const y = 310 + i * 100;
        const done = i < 4;
        s += rect(220, y, 54, 54, 'none', { stroke: P.plum, 'stroke-width': 6, rx: 10 });
        if (done) s += path(`M232 ${y + 28}l14 14l26 -32`, 'none', { stroke: P.orange, 'stroke-width': 10, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
        s += rect(310, y + 14, ctx.rng.range(260, 520), 26, P.plum, { rx: 13, opacity: done ? 0.35 : 0.85 });
      }
      // A pencil, held at an angle.
      s += group(rect(900, 620, 260, 34, P.amber, { rx: 4 }) + path('M900 620l-50 17l50 17z', P.paper) + path('M866 631l-16 6l16 6z', P.deep) + rect(1140, 620, 26, 34, P.lilac), {
        transform: 'rotate(-28 1000 637)',
      });
      s += ghost(ctx, { x: 1200, y: 330, size: 300, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [-0.8, 0.3], glowColor: P.kiro, glowOpacity: 0.45, arms: 'out', tilt: -8 });
      return s;
    },
  },

  'when-the-hook-fires-on-save': {
    orientation: 'portrait',
    signature: P.lilac,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.night], [1, P.deep]]));
      s += stars(ctx.rng, 60, [0, 0, W, H], P.lilac, 1, 2.4);
      s += glow(ctx, 640, 760, 640, 640, P.kiro, 0.4);
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI + (i / 15) * Math.PI;
        const r0 = 470 + (i % 2) * 40;
        const r1 = r0 + 110;
        s += line(640 + Math.cos(a) * r0, 820 + Math.sin(a) * r0, 640 + Math.cos(a) * r1, 820 + Math.sin(a) * r1, i % 3 ? P.amber : P.orange, 12);
      }
      s += line(400, 470, 400, 580, P.lilac, 6, { opacity: 0.6 }) + line(880, 440, 880, 560, P.lilac, 6, { opacity: 0.6 });
      s += line(440, 300, 440, 360, P.lilac, 5, { opacity: 0.4 }) + line(850, 280, 850, 330, P.lilac, 5, { opacity: 0.4 });
      s += ghost(ctx, { x: 640, y: 390, size: 340, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [0, -0.2], glowColor: P.kiro, glowOpacity: 0.5, arms: 'up' });
      // The floppy disk the ghost springs out of.
      s += rect(404, 844, 520, 520, P.black, { rx: 28, opacity: 0.4 });
      s += rect(380, 820, 520, 520, P.violet, { rx: 28 });
      s += rect(500, 820, 280, 180, '#C9C2DA');
      s += rect(680, 850, 60, 120, P.violet);
      s += rect(450, 1110, 380, 200, P.paper, { rx: 10 });
      s += rect(490, 1160, 260, 16, P.plum, { rx: 8, opacity: 0.7 }) + rect(490, 1200, 200, 16, P.plum, { rx: 8, opacity: 0.5 }) + rect(490, 1240, 230, 16, P.plum, { rx: 8, opacity: 0.5 });
      s += glyph('semicolon', 1080, 1240, 90, P.orange, 9) + glyph('slash', 200, 1180, 90, P.orange, 9);
      return s;
    },
  },

  'night-of-specs': {
    orientation: 'landscape',
    signature: P.amber,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.deep], [0.55, P.plum], [0.92, P.orange]]));
      s += stars(ctx.rng, 120, [0, 0, W, 700], P.lilac, 1, 2.8);
      s += glyph('braces', 1160, 380, 440, P.lilac, 18, 0.14);
      s += glow(ctx, 400, 320, 360, 360, P.paper, 0.25);
      s += moon(400, 320, 150, '#F6EBDC', '#D9C7E8', ctx.rng);
      let x = -20;
      while (x < W) {
        const w = ctx.rng.range(70, 150);
        const top = ctx.rng.range(720, 960);
        s += rect(x, top, w, H - top, P.black);
        if (ctx.rng.chance(0.3)) s += path(`M${n(x)} ${n(top)}L${n(x + w / 2)} ${n(top - w * 0.7)}L${n(x + w)} ${n(top)}Z`, P.black);
        for (let wy = top + 24; wy < H - 30; wy += 34) {
          for (let wx = x + 14; wx < x + w - 20; wx += 26) {
            if (ctx.rng.chance(0.22)) s += rect(wx, wy, 10, 14, P.amber, { opacity: Math.round(ctx.rng.range(0.5, 1) * 100) / 100 });
          }
        }
        x += w + ctx.rng.range(4, 20);
      }
      for (let i = 0; i < 7; i++) {
        const t = i / 6;
        const size = 50 + t * 100;
        const gx = 180 + t * 1240;
        const gy = 780 - t * 560 + Math.sin(t * Math.PI) * -60;
        s += ghost(ctx, { x: gx, y: gy, size, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [0.5, -0.3], glowColor: P.kiro, glowOpacity: 0.35, tilt: 12 - t * 18, arms: 'out' });
        // A rolled spec tucked under one arm.
        s += rect(gx + size * 0.5, gy + size * 0.5, size * 0.16, size * 0.5, P.paper, { rx: size * 0.06, transform: `rotate(${n(30 - t * 18)} ${n(gx + size * 0.58)} ${n(gy + size * 0.75)})` });
      }
      s += rect(0, 1150, W, 50, P.black);
      return s;
    },
  },
};
