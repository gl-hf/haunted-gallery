/** Era 01 — "Kiro 2025: First Haunting". Muted greys, bone and sepia; lone ghosts, candles and windows. */
import { ghost, ghostBodyPath } from '../ghost';
import { candle, stars } from '../motifs';
import { circle, clipPath, ellipse, glow, group, line, linearGradient, path, polygon, rect } from '../svg';
import type { Composition } from '../types';

const P = {
  bone: '#E7DFD0',
  paper: '#D9CEB9',
  ash: '#C4BBAA',
  stone: '#A39A8A',
  grey: '#8D8780',
  sepia: '#8A6E54',
  umber: '#5C4836',
  deep: '#3A2E25',
  soot: '#241D18',
  ghost: '#F6F2E9',
  ghostShade: '#BDB3A3',
  eye: '#211A15',
  flame: '#F0C26A',
  flameCore: '#FFF4D6',
  warm: '#F2C979',
  kiro: '#7B5CFF',
} as const;

export const firstHaunting: Record<string, Composition> = {
  'the-first-apparition': {
    orientation: 'portrait',
    signature: P.umber,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, P.bone);
      s += circle(1000, 230, 48, P.sepia, { opacity: 0.85 });
      const niche = linearGradient(ctx, [
        [0, '#9C9384'],
        [1, '#B3AA9A'],
      ]);
      s += path('M330 1280V640A310 310 0 0 1 950 640V1280Z', niche);
      s += path('M362 1280V640A278 278 0 0 1 918 640V1280', 'none', { stroke: P.umber, 'stroke-width': 3, opacity: 0.35 });
      s += rect(0, 1280, W, H - 1280, P.stone);
      s += rect(0, 1280, W, 6, P.umber, { opacity: 0.45 });
      s += ellipse(640, 1312, 150, 20, P.umber, { opacity: 0.3 });
      s += ghost(ctx, { x: 640, y: 600, size: 330, stretch: 1.32, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye, look: [0.1, 0.15], glowColor: P.kiro, glowOpacity: 0.1 });
      return s;
    },
  },

  'candle-for-one': {
    orientation: 'portrait',
    signature: P.stone,
    vignette: 0.5,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, P.deep);
      s += glow(ctx, 820, 760, 760, 760, P.warm, 0.3);
      // The ghost's long shadow on the wall.
      s += path(ghostBodyPath(400, 1.3, 4), P.soot, { transform: 'translate(250 560)', opacity: 0.45 });
      s += rect(0, 1180, W, H - 1180, P.soot);
      s += rect(0, 1180, W, 14, P.umber);
      s += ellipse(470, 1205, 120, 12, '#000', { opacity: 0.35 });
      s += candle(ctx, 820, 1180, 360, 74, { wax: '#EFE6D6', waxShade: '#C9B79C', flame: P.flame, core: P.flameCore, glow: P.warm, dish: P.sepia });
      s += ghost(ctx, { x: 470, y: 690, size: 300, fill: '#F7EBD6', shade: '#8C7458', shadeSide: -1, eyeColor: P.eye, look: [0.9, 0.05] });
      return s;
    },
  },

  'window-at-the-end-of-the-hall': {
    orientation: 'portrait',
    signature: P.bone,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, P.grey);
      s += rect(0, 1260, W, H - 1260, '#6F6A63');
      s += rect(0, 1240, W, 22, P.umber);
      s += polygon([[380, 1262], [900, 1262], [1080, 1600], [200, 1600]], P.bone, { opacity: 0.22 });
      s += path('M352 1160V560A288 288 0 0 1 928 560V1160Z', P.deep);
      const glassShape = 'M380 1150V560A260 260 0 0 1 900 560V1150Z';
      const glass = linearGradient(ctx, [
        [0, '#E1E2DC'],
        [1, '#AEB3B0'],
      ]);
      const clip = clipPath(ctx, `<path d="${glassShape}"/>`);
      let inside = path(glassShape, glass);
      inside += circle(770, 450, 70, '#F7F4EC');
      inside += path('M380 1150V1010Q520 960 640 1000T900 980V1150Z', '#8F948F', { opacity: 0.6 });
      for (let i = 0; i < 5; i++) {
        const x = 420 + i * 18;
        inside += line(x, 1150, x + ctx.rng.range(-40, 40), 820 + i * 30, '#5E625E', 6 - i * 0.8);
      }
      inside += ghost(ctx, { x: 772, y: 720, size: 220, fill: '#F4F2EC', shade: '#9FA4A2', eyeColor: P.eye, look: [-0.3, 0.05], opacity: 0.94 });
      inside += polygon([[380, 900], [900, 520], [900, 640], [380, 1020]], '#FFFFFF', { opacity: 0.13 });
      s += group(inside, { 'clip-path': clip });
      s += line(640, 300, 640, 1150, P.deep, 14, { 'stroke-linecap': 'butt' });
      s += line(380, 560, 900, 560, P.deep, 12, { 'stroke-linecap': 'butt' });
      s += line(380, 860, 900, 860, P.deep, 12, { 'stroke-linecap': 'butt' });
      s += rect(340, 1150, 600, 28, P.umber);
      return s;
    },
  },

  'portrait-of-a-quiet-guest': {
    orientation: 'portrait',
    signature: P.umber,
    signatureCorner: 'bottom-left',
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, P.paper);
      for (let x = 20; x < W; x += 80) s += rect(x, 0, 30, H, P.ash, { opacity: 0.28 });
      s += line(640, 70, 520, 210, P.umber, 3) + line(640, 70, 760, 210, P.umber, 3) + circle(640, 70, 10, P.deep);
      s += ellipse(652, 756, 420, 540, P.soot, { opacity: 0.18 });
      s += ellipse(640, 740, 420, 540, '#9C7B52');
      s += ellipse(640, 740, 396, 516, '#B8986A');
      s += ellipse(640, 740, 382, 502, '#6E5640');
      const inner = linearGradient(ctx, [
        [0, P.umber],
        [1, P.deep],
      ]);
      s += ellipse(640, 740, 368, 488, inner);
      const clip = clipPath(ctx, '<ellipse cx="640" cy="740" rx="368" ry="488"/>');
      let bust = glow(ctx, 640, 700, 340, 420, P.warm, 0.18);
      bust += ghost(ctx, { x: 640, y: 420, size: 470, stretch: 1.8, fill: P.ghost, shade: '#A89880', eyeColor: P.eye, look: [-0.35, 0] });
      // A small dark bow tie: the quiet guest dressed for the occasion.
      bust += polygon([[640, 905], [570, 870], [570, 940]], P.soot) + polygon([[640, 905], [710, 870], [710, 940]], P.soot) + circle(640, 905, 16, P.deep);
      s += group(bust, { 'clip-path': clip });
      s += rect(540, 1340, 200, 52, '#9C7B52', { rx: 4 });
      s += rect(575, 1362, 130, 8, P.deep, { opacity: 0.55, rx: 4 });
      return s;
    },
  },

  'the-long-corridor': {
    orientation: 'landscape',
    signature: P.bone,
    vignette: 0.5,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, P.grey);
      s += polygon([[0, 0], [W, 0], [900, 450], [700, 450]], '#5C5650');
      s += polygon([[0, H], [W, H], [900, 640], [700, 640]], '#6E6358');
      s += polygon([[0, 0], [700, 450], [700, 640], [0, H]], P.grey);
      s += polygon([[W, 0], [900, 450], [900, 640], [W, H]], '#7C766F');
      s += rect(700, 450, 200, 190, P.bone);
      s += glow(ctx, 800, 545, 520, 420, P.bone, 0.32);
      // Floor boards converge on the vanishing point.
      for (let i = 0; i <= 8; i++) {
        s += line(700 + (200 * i) / 8, 640, (W * i) / 8, H, P.umber, 2, { opacity: 0.3 });
      }
      s += polygon([[560, H], [1040, H], [830, 640], [770, 640]], '#7A4E3A', { opacity: 0.85 });
      // Doors on both walls.
      const topY = (x: number) => (x * 450) / 700;
      const botY = (x: number) => H - (x * 560) / 700;
      for (const [a, b] of [[120, 300], [420, 520], [590, 640]] as const) {
        const door = (x: number) => [x, botY(x) - (botY(x) - topY(x)) * 0.58] as const;
        const pts = [door(a), door(b), [b, botY(b)] as const, [a, botY(a)] as const];
        s += polygon(pts, P.deep);
        s += polygon(pts.map(([x, y]) => [W - x, y] as const), P.soot);
      }
      for (const [x, y, r] of [[800, 120, 26], [800, 300, 15], [800, 400, 8]] as const) s += ellipse(x, y, r * 2.2, r * 0.7, P.bone, { opacity: 0.8 });
      s += ellipse(800, 632, 46, 6, P.umber, { opacity: 0.35 });
      s += ghost(ctx, { x: 800, y: 512, size: 82, fill: P.ghost, shade: P.ghostShade, eyeColor: P.eye });
      return s;
    },
  },

  'still-life-with-sheet': {
    orientation: 'landscape',
    signature: P.bone,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, '#A39580');
      s += glow(ctx, 1000, 380, 820, 560, '#D9CDB6', 0.6);
      s += rect(0, 820, W, H - 820, P.sepia);
      s += rect(0, 820, W, 16, '#A3876A');
      s += rect(0, 1030, W, H - 1030, P.umber, { opacity: 0.45 });
      // Dry twigs in the vase.
      for (const [dx, h, lean] of [[-20, 300, -60], [10, 360, 30], [30, 260, 90]] as const) {
        s += path(`M${470 + dx} 440Q${470 + dx + lean * 0.3} ${440 - h * 0.6} ${470 + dx + lean} ${440 - h}`, 'none', { stroke: P.deep, 'stroke-width': 5, 'stroke-linecap': 'round' });
        s += ellipse(470 + dx + lean, 440 - h, 14, 7, P.umber, { transform: `rotate(${lean > 0 ? -30 : 30} ${470 + dx + lean} ${440 - h})` });
      }
      s += ellipse(480, 828, 170, 18, P.soot, { opacity: 0.3 });
      s += path('M430 420H510V460Q600 520 600 640Q600 800 520 820H420Q340 800 340 640Q340 520 430 460Z', '#4A3B2F');
      s += ellipse(395, 640, 22, 110, '#6E5A48', { opacity: 0.8 });
      s += ellipse(700, 828, 70, 10, P.soot, { opacity: 0.3 });
      s += circle(700, 770, 54, '#B08D57');
      s += ellipse(684, 752, 14, 20, '#D2B27A', { opacity: 0.7 });
      s += line(700, 718, 712, 690, P.deep, 5);
      // Book stack.
      s += rect(1250, 770, 230, 50, P.umber) + rect(1270, 724, 200, 46, P.stone) + rect(1240, 684, 210, 40, P.deep);
      s += rect(1250, 790, 230, 6, P.bone, { opacity: 0.4 });
      s += ellipse(1020, 830, 170, 16, P.soot, { opacity: 0.32 });
      s += ghost(ctx, { x: 1020, y: 474, size: 280, stretch: 1.25, fill: P.ghost, shade: P.ghostShade, shadeSide: 1, eyeColor: P.eye, look: [-0.6, 0.2] });
      return s;
    },
  },

  'first-light-over-the-attic': {
    orientation: 'landscape',
    signature: P.stone,
    vignette: 0.45,
    draw(ctx) {
      const { width: W, height: H } = ctx;
      let s = rect(0, 0, W, H, P.deep);
      s += polygon([[0, 620], [0, 700], [800, 90], [800, 10]], P.soot);
      s += polygon([[W, 620], [W, 700], [800, 90], [800, 10]], P.soot);
      s += rect(0, 1000, W, H - 1000, '#2E2520');
      s += polygon([[440, 760], [1160, 760], [1420, H], [180, H]], '#F1E3C6', { opacity: 0.1 });
      s += polygon([[800, 140], [400, 790], [1200, 790]], P.soot);
      const tri = 'M800 170L440 760H1160Z';
      const sky = linearGradient(ctx, [
        [0, '#F1E3C6'],
        [0.55, '#E2B985'],
        [1, '#B7865E'],
      ]);
      const clip = clipPath(ctx, `<path d="${tri}"/>`);
      let view = path(tri, sky);
      view += circle(800, 650, 120, '#F8EBCD');
      view += glow(ctx, 800, 650, 300, 220, '#FFF6DE', 0.6);
      let roofs = '';
      let x = 420;
      while (x < 1180) {
        const w = ctx.rng.range(50, 110);
        const h = ctx.rng.range(30, 90);
        roofs += rect(x, 760 - h, w, h, P.umber);
        if (ctx.rng.chance(0.5)) roofs += polygon([[x, 760 - h], [x + w / 2, 760 - h - w * 0.35], [x + w, 760 - h]], P.umber);
        x += w + ctx.rng.range(0, 16);
      }
      view += group(roofs, { opacity: 0.75 });
      s += group(view, { 'clip-path': clip });
      s += line(800, 170, 800, 760, P.soot, 12, { 'stroke-linecap': 'butt' });
      s += line(586, 520, 1014, 520, P.soot, 10, { 'stroke-linecap': 'butt' });
      s += stars(ctx.rng, 60, [380, 780, 1220, 1180], '#F7E7C4', 1.5, 4);
      s += rect(0, 880, W, 60, P.soot);
      s += rect(0, 880, W, 6, P.sepia, { opacity: 0.6 });
      s += ghost(ctx, { x: 1130, y: 612, size: 230, stretch: 1.25, fill: P.ghost, shade: '#9C8A72', shadeSide: 1, eyeColor: P.eye, look: [-0.6, -0.5] });
      return s;
    },
  },
};
