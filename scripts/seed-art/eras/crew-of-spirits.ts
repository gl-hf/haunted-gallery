/** Era 03 — "Kiro 2026: Crew of Spirits". Teal, coral and cream; groups of ghosts, boats, crews, constellations. */
import { ghost } from '../ghost';
import { constellation, hull, sparkle, stars, waves } from '../motifs';
import { circle, ellipse, glow, line, linearGradient, n, path, polygon, rect } from '../svg';
import type { Composition } from '../types';

const P = {
  teal: '#0F5E63',
  deepTeal: '#0A3A40',
  abyss: '#072A2F',
  aqua: '#5FB8B0',
  mint: '#A9DCD2',
  coral: '#F27A62',
  peach: '#F6B39A',
  cream: '#F4EAD8',
  sand: '#E6D3B3',
  navy: '#12324A',
  ghost: '#FFFDF7',
  ghostShade: '#B9D3CD',
  eye: '#102B2C',
  gold: '#E9B44C',
} as const;

const crewGhost = { fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye } as const;

function birds(points: ReadonlyArray<readonly [number, number, number]>, color: string): string {
  return points
    .map(([x, y, s]) => path(`M${n(x - s)} ${n(y)}q${n(s * 0.5)} ${n(-s * 0.5)} ${n(s)} 0q${n(s * 0.5)} ${n(-s * 0.5)} ${n(s)} 0`, 'none', { stroke: color, 'stroke-width': Math.max(2, s * 0.14), 'stroke-linecap': 'round', opacity: 0.7 }))
    .join('');
}

export const crewOfSpirits: Record<string, Composition> = {
  'crew-of-spirits': {
    orientation: 'landscape',
    signature: P.cream,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.cream], [1, P.peach]]));
      s += circle(800, 560, 230, P.coral);
      s += birds([[300, 260, 26], [370, 300, 18], [1250, 220, 22]], P.navy);
      s += rect(0, 700, W, H - 700, P.teal);
      s += rect(0, 940, W, H - 940, P.deepTeal);
      for (let i = 0; i < 6; i++) {
        const w = 420 - i * 60;
        s += rect(800 - w / 2, 720 + i * 30, w, 10, P.coral, { rx: 5, opacity: 0.7 - i * 0.08 });
      }
      s += waves(ctx.rng, 720, 1180, W, P.aqua, 5, 18);
      s += line(1150, 830, 1150, 450, P.navy, 10);
      s += polygon([[1150, 455], [1260, 490], [1150, 525]], P.coral);
      const crew = [
        { x: 480, size: 150, look: [-0.4, 0] as const, tilt: -6 },
        { x: 640, size: 180, look: [0.2, -0.2] as const, tilt: 3 },
        { x: 800, size: 205, look: [0, 0.1] as const, tilt: 0 },
        { x: 965, size: 172, look: [-0.3, -0.1] as const, tilt: -4 },
        { x: 1120, size: 140, look: [0.6, 0] as const, tilt: 7 },
      ];
      for (const g of crew) s += ghost(ctx, { ...crewGhost, x: g.x, y: 832 - g.size * 1.22, size: g.size, look: g.look, tilt: g.tilt });
      s += line(400, 880, 260, 1010, P.navy, 9) + line(1200, 880, 1340, 1010, P.navy, 9);
      s += hull(800, 830, 860, 150, P.navy, P.coral);
      return s;
    },
  },

  'the-navigator': {
    orientation: 'portrait',
    signature: P.mint,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.abyss], [1, P.deepTeal]]));
      s += stars(ctx.rng, 130, [0, 0, W, 1300], P.cream, 1, 3);
      s += constellation([[160, 220], [290, 160], [420, 250], [380, 400], [520, 460]], P.cream, 3, 7);
      s += constellation([[820, 140], [960, 230], [1120, 180], [1060, 360]], P.cream, 3, 7, [[0, 1], [1, 2], [1, 3]]);
      s += constellation([[150, 640], [230, 760], [130, 860]], P.cream, 3, 6);
      s += sparkle(1080, 560, 34, P.cream) + sparkle(260, 1040, 22, P.mint, 0.8);
      s += circle(640, 1000, 380, 'none', { stroke: P.coral, 'stroke-width': 6 });
      s += circle(640, 1000, 340, 'none', { stroke: P.aqua, 'stroke-width': 2, opacity: 0.7 });
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const r0 = i % 8 === 0 ? 300 : 322;
        s += line(640 + Math.cos(a) * r0, 1000 + Math.sin(a) * r0, 640 + Math.cos(a) * 340, 1000 + Math.sin(a) * 340, P.aqua, i % 8 === 0 ? 5 : 2, { opacity: 0.8 });
      }
      s += polygon([[640, 560], [664, 640], [640, 624], [616, 640]], P.coral);
      s += ghost(ctx, { ...crewGhost, x: 640, y: 760, size: 360, look: [0.35, -0.85], glowColor: P.aqua, glowOpacity: 0.3, arms: 'hold' });
      s += `<g transform="rotate(-38 800 1010)">${rect(800, 990, 230, 42, P.gold, { rx: 8 })}${rect(1010, 982, 56, 58, P.coral, { rx: 6 })}${rect(860, 990, 14, 42, P.navy, { opacity: 0.5 })}</g>`;
      s += ellipse(820, 1012, 40, 26, P.ghost);
      s += rect(0, 1420, W, H - 1420, P.abyss);
      s += waves(ctx.rng, 1430, 1590, W, P.aqua, 4, 8, 0.5);
      return s;
    },
  },

  'all-hands-on-deck': {
    orientation: 'landscape',
    signature: P.cream,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.cream], [1, P.peach]]));
      s += circle(260, 290, 90, P.coral);
      s += birds([[1380, 180, 24], [1440, 230, 16]], P.navy);
      s += rect(0, 860, W, H - 860, P.teal);
      s += rect(0, 1040, W, H - 1040, P.deepTeal);
      s += waves(ctx.rng, 870, 1180, W, P.aqua, 5, 16);
      const sail = (x: number, top: number, w: number, h: number, fill: string) =>
        path(`M${n(x - w / 2)} ${n(top)}H${n(x + w / 2)}Q${n(x + w * 0.58)} ${n(top + h / 2)} ${n(x + w / 2 + w * 0.04)} ${n(top + h)}H${n(x - w / 2 - w * 0.04)}Q${n(x - w * 0.42)} ${n(top + h / 2)} ${n(x - w / 2)} ${n(top)}Z`, fill);
      s += line(360, 830, 640, 230, P.navy, 3, { opacity: 0.6 }) + line(1240, 830, 980, 300, P.navy, 3, { opacity: 0.6 }) + line(640, 230, 980, 300, P.navy, 3, { opacity: 0.6 });
      s += line(640, 830, 640, 200, P.navy, 14) + line(980, 830, 980, 280, P.navy, 14);
      s += sail(640, 300, 320, 250, P.cream) + sail(640, 590, 370, 190, P.coral);
      s += sail(980, 360, 280, 220, P.cream) + sail(980, 620, 310, 160, P.coral);
      s += polygon([[640, 200], [730, 222], [640, 244]], P.coral) + polygon([[980, 280], [1060, 298], [980, 316]], P.navy);
      s += ghost(ctx, { ...crewGhost, x: 640, y: 150, size: 84, look: [0.6, -0.2] });
      s += rect(596, 222, 88, 46, P.navy, { rx: 6 });
      s += ghost(ctx, { ...crewGhost, x: 1250, y: 500, size: 72, look: [-0.5, 0.2], tilt: 22, arms: 'up' });
      for (const [x, size, look] of [[450, 120, [0.5, 0]], [800, 140, [0, 0.1]], [1150, 112, [-0.5, -0.1]]] as const) {
        s += ghost(ctx, { ...crewGhost, x, y: 822 - size * 1.2, size, look, arms: 'out' });
      }
      s += hull(800, 820, 920, 170, P.navy, P.cream);
      for (let i = 0; i < 6; i++) s += circle(500 + i * 120, 870, 12, P.cream, { opacity: 0.85 });
      return s;
    },
  },

  'constellation-of-friends': {
    orientation: 'portrait',
    signature: P.mint,
    signatureCorner: 'bottom-left',
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.navy], [1, P.abyss]]));
      s += stars(ctx.rng, 170, [0, 0, W, H], P.cream, 1, 3);
      s += circle(1060, 230, 70, P.coral);
      const pts = [[320, 420], [620, 320], [920, 560], [760, 920], [400, 1010], [640, 1300]] as const;
      s += constellation(pts, P.cream, 3, 9, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [3, 5], [4, 5]]);
      const sizes = [150, 170, 140, 190, 160, 130];
      const looks = [[0.6, -0.3], [0.5, 0.4], [-0.4, 0.6], [-0.5, -0.2], [0.6, 0.3], [0, -0.7]] as const;
      pts.forEach(([x, y], i) => {
        const size = sizes[i];
        s += ghost(ctx, { ...crewGhost, x, y: y - size * 0.65, size, look: looks[i], glowColor: P.aqua, glowOpacity: 0.28, tilt: ctx.rng.range(-9, 9) });
      });
      for (let i = 0; i < 10; i++) s += sparkle(ctx.rng.range(60, W - 60), ctx.rng.range(60, H - 60), ctx.rng.range(8, 20), P.mint, 0.75);
      return s;
    },
  },

  'rowing-to-the-lighthouse': {
    orientation: 'landscape',
    signature: P.mint,
    signatureCorner: 'bottom-left',
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.abyss], [1, P.teal]]));
      s += stars(ctx.rng, 120, [0, 0, W, 700], P.cream, 1, 2.6);
      s += polygon([[1260, 330], [0, 90], [0, 430], [1260, 352]], P.cream, { opacity: 0.16 });
      s += polygon([[1260, 330], [W, 260], [W, 400], [1260, 352]], P.cream, { opacity: 0.12 });
      s += glow(ctx, 1260, 345, 220, 180, P.gold, 0.55);
      s += rect(0, 760, W, H - 760, P.deepTeal);
      for (let i = 0; i < 8; i++) s += rect(1230 + ctx.rng.range(-30, 30), 790 + i * 34, 70 - i * 6, 8, P.cream, { rx: 4, opacity: 0.5 - i * 0.05 });
      s += waves(ctx.rng, 780, 1180, W, P.aqua, 4, 16, 0.5);
      s += path('M1080 820Q1120 730 1210 760Q1260 700 1330 750Q1420 730 1480 820Z', P.navy);
      s += polygon([[1195, 790], [1325, 790], [1298, 390], [1222, 390]], P.cream);
      s += polygon([[1205, 650], [1315, 650], [1309, 560], [1211, 560]], P.coral);
      s += polygon([[1214, 520], [1306, 520], [1300, 440], [1220, 440]], P.coral);
      s += rect(1222, 320, 76, 70, P.gold);
      s += line(1260, 320, 1260, 390, P.navy, 4);
      s += polygon([[1210, 322], [1310, 322], [1260, 270]], P.navy);
      s += rect(1206, 386, 108, 12, P.navy);
      for (const [x, size, look] of [[395, 104, [-0.4, 0]], [520, 128, [0.6, -0.3]], [645, 98, [0.7, -0.2]]] as const) {
        s += ghost(ctx, { ...crewGhost, x, y: 846 - size * 1.18, size, look });
      }
      s += line(380, 870, 230, 960, P.navy, 8) + line(660, 870, 810, 960, P.navy, 8);
      s += hull(520, 850, 460, 90, P.coral, P.cream);
      return s;
    },
  },

  'the-crew-photograph': {
    orientation: 'portrait',
    signature: P.cream,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.teal], [1, P.deepTeal]]));
      s += glow(ctx, 640, 900, 620, 520, P.aqua, 0.35);
      s += rect(0, 1250, W, H - 1250, P.sand);
      s += rect(0, 1250, W, 18, P.coral);
      s += path('M0 200Q640 360 1280 200', 'none', { stroke: P.cream, 'stroke-width': 3 });
      const flags = [P.coral, P.cream, P.gold];
      for (let i = 1; i < 12; i++) {
        const t = i / 12;
        const x = t * W;
        const y = (1 - t) * (1 - t) * 200 + 2 * (1 - t) * t * 360 + t * t * 200;
        s += polygon([[x - 30, y], [x + 30, y], [x, y + 70]], flags[i % 3]);
      }
      const back = [[300, -4], [520, 3], [760, -2], [980, 5]] as const;
      for (const [x, tilt] of back) s += ghost(ctx, { ...crewGhost, x, y: 600, size: 200, tilt });
      const front = [[400, 250], [640, 270], [880, 245]] as const;
      for (const [x, size] of front) s += ellipse(x, 1262, size * 0.55, 18, P.navy, { opacity: 0.18 });
      for (const [x, size] of front) s += ghost(ctx, { ...crewGhost, x, y: 1240 - size * 1.32, size, arms: 'out' });
      // Captain's cap on the middle ghost.
      const capY = 1240 - 270 * 1.32;
      s += path(`M${640 - 112} ${n(capY + 54)}Q640 ${n(capY - 30)} ${640 + 112} ${n(capY + 54)}Z`, P.navy);
      s += rect(640 - 128, capY + 46, 256, 20, P.navy, { rx: 10 });
      s += circle(640, capY + 26, 12, P.gold);
      s += rect(52, 52, W - 104, H - 104, 'none', { stroke: P.cream, 'stroke-width': 3, opacity: 0.4 });
      return s;
    },
  },

  'harbour-at-low-tide': {
    orientation: 'portrait',
    signature: P.cream,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, linearGradient(ctx, [[0, P.peach], [1, P.coral]]));
      s += circle(420, 780, 140, P.cream, { opacity: 0.92 });
      s += birds([[880, 300, 26], [960, 350, 18], [300, 420, 16]], P.navy);
      let x = 0;
      while (x < W) {
        const w = ctx.rng.range(40, 90);
        const h = ctx.rng.range(20, 60);
        s += rect(x, 900 - h, w, h, P.navy, { opacity: 0.85 });
        x += w;
      }
      s += rect(0, 900, W, H - 900, linearGradient(ctx, [[0, P.teal], [1, P.deepTeal]]));
      for (let i = 0; i < 8; i++) s += rect(420 - (240 - i * 22) / 2, 920 + i * 30, 240 - i * 22, 9, P.cream, { rx: 4, opacity: 0.6 - i * 0.06 });
      s += waves(ctx.rng, 930, 1580, W, P.aqua, 4, 16, 0.5);
      for (const px of [740, 880, 1020, 1160]) {
        s += rect(px - 11, 1075, 22, 170, P.navy);
        s += rect(px - 11, 1262, 22, 130, P.navy, { opacity: 0.28 });
      }
      s += rect(700, 1050, 600, 30, P.navy);
      s += line(260, 1180, 260, 1040, P.navy, 5) + polygon([[264, 1050], [264, 1150], [340, 1150]], P.cream);
      s += hull(260, 1180, 220, 50, P.coral);
      s += line(480, 1300, 480, 1190, P.navy, 4);
      s += hull(480, 1300, 180, 40, P.cream);
      s += line(700, 930, 540, 800, P.navy, 6);
      s += path('M540 800Q560 1000 548 1210', 'none', { stroke: P.cream, 'stroke-width': 2 });
      s += circle(548, 1212, 10, P.coral);
      s += ghost(ctx, { ...crewGhost, x: 800, y: 1065 - 170 * 1.2, size: 170, stretch: 1.2, look: [-0.7, 0.4], arms: 'out' });
      return s;
    },
  },
};
