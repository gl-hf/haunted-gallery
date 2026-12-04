import fc from 'fast-check';
import {
  FALLS,
  LAYERS,
  NEAR_GROUND_BAND,
  NEAR_GROUND_TOP,
  NEAR_SECTION_Y,
  NEAR_TALL_GROUPS,
  NEAR_TALL_PINES,
  TURN,
  fallHalfWidth,
  layer,
} from './layout';
import { featureX, fract, layerOffset, parallaxTiles, proximity, waterfallAudio, wrapSigned } from './pan';

const circ = (a: number, b: number) => {
  const d = Math.abs(a - b) % 1;
  return Math.min(d, 1 - d);
};
const pan = fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true });
const par = fc.double({ min: -1, max: 1, noNaN: true });
const aspect = fc.double({ min: 0.5, max: 2.6, noNaN: true });

describe('layout', () => {
  it('tiled layers repeat a whole number of times per turn and stay near their natural width', () => {
    for (const l of LAYERS) {
      if (l.repeats === 0) continue;
      expect(Number.isInteger(l.repeats)).toBe(true);
      expect(l.width * l.repeats).toBeCloseTo(TURN, 12);
      const natural = (l.texture[0] / l.texture[1]) * l.height;
      expect(Math.abs(l.width / natural - 1)).toBeLessThan(0.1);
    }
  });

  it('textures respect the size budget', () => {
    for (const l of LAYERS) {
      expect(l.texture[0]).toBeLessThanOrEqual(2560);
      expect(l.texture[1]).toBeLessThanOrEqual(1024);
    }
    expect(layer('sky').texture[0]).toBeLessThanOrEqual(1024);
    expect(layer('sky').texture[1]).toBeLessThanOrEqual(512);
  });

  it('the tall near pines fit inside their column rects (so the split near layer never clips a crown)', () => {
    // pineD in the generator: crown from the tip down to 94 % of h, tier spread ≤ w/2 · 1.18 · f^0.9, trunk base 0.01 below ground
    const lit = 0.0035;
    for (const p of NEAR_TALL_PINES) {
      const group = NEAR_TALL_GROUPS.find((g) => p.x >= g.x0 && p.x <= g.x1);
      expect(group).toBeDefined();
      for (const ground of NEAR_GROUND_BAND) {
        const base = ground - 0.01;
        const top = base + p.h;
        const spread = (y: number) => {
          const f = Math.min(1, Math.max(0, (top - y) / (0.94 * p.h)));
          return (p.w / 2) * 1.18 * f ** 0.9 + p.w * 0.02 + lit;
        };
        const sLow = spread(NEAR_GROUND_TOP);
        expect(p.x - sLow).toBeGreaterThanOrEqual(group!.x0);
        expect(p.x + sLow).toBeLessThanOrEqual(group!.x1);
        if (top > NEAR_SECTION_Y) {
          const sUp = spread(NEAR_SECTION_Y);
          expect(p.x - sUp).toBeGreaterThanOrEqual(group!.ux0);
          expect(p.x + sUp).toBeLessThanOrEqual(group!.ux1);
        }
      }
    }
  });

  it('the falling sheet widens from the lip to the pool', () => {
    expect(fallHalfWidth(FALLS.lipY)).toBeCloseTo(FALLS.topHalfWidth, 6);
    expect(fallHalfWidth(FALLS.poolY)).toBeGreaterThan(fallHalfWidth(FALLS.lipY));
  });
});

describe('wrap helpers', () => {
  it('wrapSigned lands in [-0.5, 0.5) and differs from v by an integer', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e4, max: 1e4, noNaN: true }), (v) => {
        const w = wrapSigned(v);
        expect(w).toBeGreaterThanOrEqual(-0.5);
        expect(w).toBeLessThan(0.5);
        expect(Math.abs(v - w - Math.round(v - w))).toBeLessThan(1e-6);
      }),
    );
  });

  it('fract lands in [0, 1)', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e4, max: 1e4, noNaN: true }), (v) => {
        const f = fract(v);
        expect(f).toBeGreaterThanOrEqual(0);
        expect(f).toBeLessThan(1);
      }),
    );
  });
});

describe('layerOffset', () => {
  it('is seamless across a full turn: offset(pan) ≡ offset(pan + 1)', () => {
    fc.assert(
      fc.property(pan, fc.integer({ min: 1, max: 8 }), par, fc.double({ min: -0.1, max: 0.1, noNaN: true }), (p, k, px, a) => {
        expect(circ(layerOffset(p, k, px, a), layerOffset(p + 1, k, px, a))).toBeLessThan(1e-9);
      }),
    );
  });

  it('moves continuously: a small pan step moves the offset by at most k·|Δ|', () => {
    fc.assert(
      fc.property(pan, fc.integer({ min: 1, max: 8 }), par, fc.double({ min: -1e-3, max: 1e-3, noNaN: true }), (p, k, px, d) => {
        const a = 0.02;
        expect(circ(layerOffset(p, k, px, a), layerOffset(p + d, k, px, a))).toBeLessThanOrEqual(k * Math.abs(d) + 1e-9);
      }),
    );
  });

  it('the nearest layer moves 2–3 % of the viewport width with full parallax, the sky ≈ 0.3 %', () => {
    const near = layer('near');
    const sky = layer('sky');
    const shift = (l: typeof near) => (parallaxTiles(l, 16 / 9) * l.width) / (16 / 9);
    expect(shift(near)).toBeGreaterThanOrEqual(0.02);
    expect(shift(near)).toBeLessThanOrEqual(0.03);
    expect(shift(sky)).toBeCloseTo(0.003, 6);
  });
});

describe('featureX', () => {
  it('is identical at pan and pan + 1 and lies in [-T/2, T/2)', () => {
    fc.assert(
      fc.property(pan, fc.double({ min: 0, max: 1, noNaN: true }), par, (p, phase, px) => {
        const a = featureX(p, phase, px, 0.03);
        const b = featureX(p + 1, phase, px, 0.03);
        expect(Math.abs(a - b)).toBeLessThan(1e-9);
        expect(a).toBeGreaterThanOrEqual(-TURN / 2);
        expect(a).toBeLessThan(TURN / 2);
      }),
    );
  });

  it('is centred at pan = phase and scrolls one full turn per pan turn', () => {
    expect(featureX(0, 0)).toBe(0);
    expect(featureX(0.25, 0)).toBeCloseTo(-TURN / 4, 12);
    expect(featureX(0.75, 0)).toBeCloseTo(TURN / 4, 12);
  });
});

describe('proximity / waterfallAudio', () => {
  it('stays in [0, 1], is 1 when centred and 0 when fully off-screen', () => {
    fc.assert(
      fc.property(fc.double({ min: -TURN, max: TURN, noNaN: true }), aspect, (x, asp) => {
        const p = proximity(x, asp, 0.5);
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(1);
        if (Math.abs(x) >= asp / 2 + 0.25) expect(p).toBe(0);
      }),
    );
    expect(proximity(0, 1.6, 0.5)).toBe(1);
  });

  it('does not increase as the feature moves away', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: TURN / 2, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), aspect, (x, dx, asp) => {
        expect(proximity(x + dx, asp, 0.5)).toBeLessThanOrEqual(proximity(x, asp, 0.5));
        expect(proximity(-x - dx, asp, 0.5)).toBeLessThanOrEqual(proximity(-x, asp, 0.5));
      }),
    );
  });

  it('maps the waterfall to stereo pan and is loudest when it is centred', () => {
    const out = { pan: 0, proximity: 0 };
    fc.assert(
      fc.property(pan, aspect, (p, asp) => {
        const hint = waterfallAudio(out, p, asp, 0);
        expect(hint).toBe(out);
        expect(hint.proximity).toBeLessThanOrEqual(waterfallAudio({ pan: 0, proximity: 0 }, 0, asp, 0).proximity);
        const again = waterfallAudio({ pan: 0, proximity: 0 }, p + 1, asp, 0);
        expect(again.pan).toBeCloseTo(hint.pan, 9);
        expect(again.proximity).toBeCloseTo(hint.proximity, 9);
      }),
    );
    const centred = waterfallAudio(out, 0, 16 / 9, 0);
    expect(centred.pan).toBe(0);
    expect(centred.proximity).toBe(1);
    // a quarter turn later it is off-screen to the left
    const left = waterfallAudio({ pan: 0, proximity: 0 }, 0.25, 16 / 9, 0);
    expect(left.pan).toBeLessThan(-1);
    expect(left.proximity).toBe(0);
  });
});
