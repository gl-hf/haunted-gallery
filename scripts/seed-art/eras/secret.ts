/** The secret work: "The Last Spirit". Gold on black, a crowned ghost, many tiny eyes watching from the dark. */
import { ghost } from '../ghost';
import { crown, sparkle, stars, tinyEyes } from '../motifs';
import { circle, glow, line, path, rect } from '../svg';
import type { Composition } from '../types';

const P = {
  black: '#07060A',
  night: '#100D14',
  gold: '#D4A73C',
  paleGold: '#F3D98A',
  darkGold: '#7A5A1C',
  ghost: '#FBF6E8',
  ghostShade: '#C9A85A',
  ruby: '#B3263A',
} as const;

export const secret: Record<string, Composition> = {
  'the-last-spirit': {
    orientation: 'portrait',
    signature: P.gold,
    vignette: 0.6,
    grain: 0.65,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, P.black);
      s += glow(ctx, 640, 860, 700, 700, P.gold, 0.2);
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r0 = 330;
        const r1 = i % 2 ? 560 : 680;
        s += line(640 + Math.cos(a) * r0, 860 + Math.sin(a) * r0, 640 + Math.cos(a) * r1, 860 + Math.sin(a) * r1, P.gold, i % 2 ? 1.5 : 2.5, { opacity: 0.22 });
      }
      s += stars(ctx.rng, 140, [80, 80, W - 80, H - 80], P.paleGold, 0.8, 2.4);
      s += tinyEyes(ctx.rng, 90, [100, 110, W - 100, H - 110], P.paleGold, ctx.eyesClosed, { x: 640, y: 880, r: 470 });
      s += ghost(ctx, { x: 640, y: 640, size: 420, stretch: 1.3, fill: P.ghost, shade: P.ghostShade, eyeColor: P.black, glowColor: P.gold, glowOpacity: 0.42, arms: 'out' });
      s += crown(640, 668, 210, { gold: P.gold, shade: P.darkGold, jewel: P.ruby });
      s += sparkle(560, 520, 18, P.paleGold) + sparkle(752, 470, 12, P.paleGold, 0.8);
      // Art-deco frame with stepped corners.
      s += rect(60, 60, W - 120, H - 120, 'none', { stroke: P.gold, 'stroke-width': 3, opacity: 0.7 });
      s += rect(78, 78, W - 156, H - 156, 'none', { stroke: P.gold, 'stroke-width': 1.5, opacity: 0.45 });
      for (const [cx, cy, sx, sy] of [[60, 60, 1, 1], [W - 60, 60, -1, 1], [60, H - 60, 1, -1], [W - 60, H - 60, -1, -1]] as const) {
        for (const r of [40, 64, 88]) {
          s += path(`M${cx + sx * r} ${cy}A${r} ${r} 0 0 ${sx * sy > 0 ? 1 : 0} ${cx} ${cy + sy * r}`, 'none', { stroke: P.gold, 'stroke-width': 2, opacity: 0.55 });
        }
      }
      s += line(500, 1420, 780, 1420, P.gold, 2, { opacity: 0.7 });
      s += path('M640 1404L656 1420L640 1436L624 1420Z', P.gold);
      s += circle(640, 180, 6, P.gold, { opacity: 0.8 });
      return s;
    },
  },
};
