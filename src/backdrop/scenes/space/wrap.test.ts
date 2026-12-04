import fc from 'fast-check';
import { clamp01, layerX, mulberry32, smoothstep, wrap01, wrapCentered } from './wrap';

const real = fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true });

describe('wrap01', () => {
  it('lands in [0, 1)', () => {
    fc.assert(fc.property(real, (x) => {
      const r = wrap01(x);
      return r >= 0 && r < 1;
    }));
  });

  it('handles tiny negatives that would round to 1', () => {
    expect(wrap01(-1e-20)).toBe(0);
    expect(wrap01(-0.25)).toBeCloseTo(0.75);
  });

  it('is periodic with period 1', () => {
    fc.assert(fc.property(fc.double({ min: -1000, max: 1000, noNaN: true }), fc.integer({ min: -50, max: 50 }), (x, k) => {
      const d = Math.abs(wrap01(x + k) - wrap01(x));
      return d < 1e-9 || Math.abs(d - 1) < 1e-9;
    }));
  });
});

describe('wrapCentered', () => {
  it('lands in [-0.5, 0.5) and differs from x by an integer', () => {
    fc.assert(fc.property(fc.double({ min: -1000, max: 1000, noNaN: true }), (x) => {
      const r = wrapCentered(x);
      const k = x - r;
      return r >= -0.5 && r < 0.5 && Math.abs(k - Math.round(k)) < 1e-9;
    }));
  });

  it('is the identity inside the range', () => {
    fc.assert(fc.property(fc.double({ min: -0.4999, max: 0.4999, noNaN: true }), (x) => Math.abs(wrapCentered(x) - x) < 1e-12));
  });
});

describe('layerX', () => {
  it('puts the object at most half a repeat from the centre (before parallax)', () => {
    fc.assert(fc.property(
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.double({ min: -10, max: 10, noNaN: true }),
      fc.double({ min: 0.5, max: 16, noNaN: true }),
      (u, pan, w) => Math.abs(layerX(u, pan, 0, w, 0)) <= w / 2 + 1e-9,
    ));
  });

  it('a whole turn of pan returns the object to the same place (seamless)', () => {
    fc.assert(fc.property(
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.double({ min: -10, max: 10, noNaN: true }),
      fc.integer({ min: -5, max: 5 }),
      (u, pan, k) => {
        const a = layerX(u, pan, 0, 8, 0);
        const b = layerX(u, pan + k, 0, 8, 0);
        // either identical or exactly on the ±half-turn wrap point
        return Math.abs(a - b) < 1e-6 || Math.abs(Math.abs(a - b) - 8) < 1e-6;
      },
    ));
  });

  it('moves opposite the parallax offset', () => {
    expect(layerX(0.1, 0, 0, 8, 0.02)).toBeCloseTo(0.8 - 0.02);
  });
});

describe('small helpers', () => {
  it('clamp01 and smoothstep stay in [0, 1]', () => {
    fc.assert(fc.property(real, (x) => {
      const c = clamp01(x);
      const s = smoothstep(0, 1, x);
      return c >= 0 && c <= 1 && s >= 0 && s <= 1;
    }));
  });

  it('mulberry32 is deterministic and in [0, 1)', () => {
    fc.assert(fc.property(fc.integer(), (seed) => {
      const a = mulberry32(seed);
      const b = mulberry32(seed);
      for (let i = 0; i < 20; i++) {
        const x = a();
        if (x !== b() || x < 0 || x >= 1) return false;
      }
      return true;
    }));
  });
});
