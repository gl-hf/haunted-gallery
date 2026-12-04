import fc from 'fast-check';
import { buildLattice, labelValue, mulberry32, segmentGrowth } from './latticeMath';

describe('buildLattice', () => {
  it('is deterministic per seed', () => {
    const a = buildLattice({ radius: 8, height: 5, count: 30, seed: 3 });
    const b = buildLattice({ radius: 8, height: 5, count: 30, seed: 3 });
    expect(a.positions).toEqual(b.positions);
    expect(a.labels).toEqual(b.labels);
  });

  it('produces consistent buffers, bounded geometry and labels', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 30, noNaN: true }),
        fc.double({ min: 0, max: 20, noNaN: true }),
        fc.integer({ min: 0, max: 80 }),
        fc.integer({ min: 0, max: 40 }),
        fc.integer(),
        (radius, height, count, labels, seed) => {
          const d = buildLattice({ radius, height, count, labels, seed });
          expect(d.positions.length).toBe(d.segmentCount * 6);
          expect(d.starts.length).toBe(d.segmentCount * 6);
          expect(d.delays.length).toBe(d.segmentCount * 2);
          expect(d.segmentCount).toBeGreaterThanOrEqual(count * 3);
          expect(d.labels.length).toBeLessThanOrEqual(labels);
          if (count > 0) expect(d.labels.length).toBe(Math.min(labels, d.labels.length));
          const cell = radius / 6;
          // every vertex within the shell + motif size (+ snapping slack)
          const maxR = radius + cell * 5;
          for (let i = 0; i < d.positions.length; i += 3) {
            expect(Math.hypot(d.positions[i], d.positions[i + 2])).toBeLessThanOrEqual(maxR);
            expect(Math.abs(d.positions[i + 1])).toBeLessThanOrEqual(height / 2 + cell * 2);
          }
          for (const v of d.delays) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
          }
          // both vertices of a segment share the segment start
          for (let s = 0; s < d.segmentCount; s++) {
            for (let k = 0; k < 3; k++) {
              expect(d.starts[s * 6 + k]).toBe(d.positions[s * 6 + k]);
              expect(d.starts[s * 6 + 3 + k]).toBe(d.positions[s * 6 + k]);
            }
          }
          for (const l of d.labels) {
            expect(l.base).toBeGreaterThanOrEqual(0);
            expect(l.base).toBeLessThan(100);
          }
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe('segmentGrowth', () => {
  it('is monotonic in growth, within [0, 1], and complete at grow = 1', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (a, b, delay) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(segmentGrowth(hi, delay)).toBeGreaterThanOrEqual(segmentGrowth(lo, delay));
        expect(segmentGrowth(lo, delay)).toBeGreaterThanOrEqual(0);
        expect(segmentGrowth(1, delay)).toBe(1);
        expect(segmentGrowth(0, delay)).toBe(0);
      }),
    );
  });
});

describe('labelValue', () => {
  it('always yields a two-digit value and counts up from base', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 59 }), fc.integer({ min: 0, max: 40 }), fc.double({ noNaN: false }), (base, span, g) => {
        const v = labelValue(base, span, g);
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(100);
      }),
    );
    expect(labelValue(12, 20, 0)).toBe(12);
    expect(labelValue(12, 20, 0.5)).toBe(22);
  });
});

describe('mulberry32', () => {
  it('returns values in [0, 1)', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const r = mulberry32(seed);
        for (let i = 0; i < 20; i++) {
          const v = r();
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(1);
        }
      }),
    );
  });
});
