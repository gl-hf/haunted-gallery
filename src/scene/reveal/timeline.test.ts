import fc from 'fast-check';
import { clampDelta, latticeFade, latticeGrowth, revealPhases, revealProgressAt, sparkleIntensity } from './timeline';

const t01 = fc.double({ min: 0, max: 1, noNaN: true });
const anyT = fc.double({ noNaN: false });
const pair = fc.tuple(t01, t01).map(([a, b]): [number, number] => (a <= b ? [a, b] : [b, a]));

describe('revealPhases', () => {
  it('keeps every phase in [0, 1] for any input', () => {
    fc.assert(
      fc.property(anyT, (t) => {
        const p = revealPhases(t);
        for (const v of Object.values(p)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }),
    );
  });

  it('mask and solid are monotonic; lattice growth is monotonic, its fade decreasing', () => {
    fc.assert(
      fc.property(pair, ([a, b]) => {
        const pa = revealPhases(a);
        const pb = revealPhases(b);
        expect(pb.mask).toBeGreaterThanOrEqual(pa.mask);
        expect(pb.solid).toBeGreaterThanOrEqual(pa.solid);
        expect(latticeGrowth(b)).toBeGreaterThanOrEqual(latticeGrowth(a));
        expect(latticeFade(b)).toBeLessThanOrEqual(latticeFade(a));
      }),
    );
  });

  it('settles at t >= 1: solid, fully masked in, no wire/glow/lattice', () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 1e6, noNaN: true }), (t) => {
        expect(revealPhases(t)).toEqual({ mask: 1, wire: 0, glow: 0, solid: 1, lattice: 0 });
      }),
    );
  });

  it('starts empty at t <= 0', () => {
    expect(revealPhases(0)).toEqual({ mask: 0, wire: 0, glow: 0, solid: 0, lattice: 0 });
    expect(revealPhases(-5).solid).toBe(0);
  });

  it('follows the reveal sequence', () => {
    // mask completes by 0.35
    expect(revealPhases(0.35).mask).toBe(1);
    // wire peaks around 0.3 and dominates early
    const wirePeak = [0.2, 0.25, 0.3, 0.35, 0.4, 0.5].reduce((best, t) => (revealPhases(t).wire > revealPhases(best).wire ? t : best));
    expect(wirePeak).toBeGreaterThanOrEqual(0.3);
    expect(wirePeak).toBeLessThanOrEqual(0.55);
    expect(revealPhases(0.3).wire).toBeGreaterThan(0.95);
    // glow: none before 0.35, peak at 0.5, decays after
    expect(revealPhases(0.34).glow).toBe(0);
    expect(revealPhases(0.5).glow).toBeCloseTo(1, 5);
    expect(revealPhases(0.7).glow).toBeLessThan(revealPhases(0.5).glow);
    // solid window 0.5 – 0.85
    expect(revealPhases(0.5).solid).toBe(0);
    expect(revealPhases(0.85).solid).toBe(1);
    // lattice: grows 0.1 – 0.5, holds, fades 0.75 – 1
    expect(revealPhases(0.1).lattice).toBe(0);
    expect(revealPhases(0.6).lattice).toBe(1);
    expect(revealPhases(0.9).lattice).toBeLessThan(1);
  });

  it('treats NaN as finished so content is never left hidden', () => {
    expect(revealPhases(NaN).solid).toBe(1);
  });
});

describe('revealProgressAt', () => {
  it('is 0 during the delay, linear afterwards, clamped to 1', () => {
    expect(revealProgressAt(0.5, 2, 1)).toBe(0);
    expect(revealProgressAt(2, 2, 1)).toBeCloseTo(0.5);
    expect(revealProgressAt(10, 2, 1)).toBe(1);
    expect(revealProgressAt(0, 0)).toBe(1);
  });

  it('is monotonic in elapsed time and within [0, 1]', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0.01, max: 10, noNaN: true }),
        fc.double({ min: 0, max: 5, noNaN: true }),
        (a, b, d, delay) => {
          const [lo, hi] = a <= b ? [a, b] : [b, a];
          const plo = revealProgressAt(lo, d, delay);
          const phi = revealProgressAt(hi, d, delay);
          expect(phi).toBeGreaterThanOrEqual(plo);
          expect(plo).toBeGreaterThanOrEqual(0);
          expect(phi).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
});

describe('sparkleIntensity / clampDelta', () => {
  it('flashes only at the start', () => {
    expect(sparkleIntensity(0)).toBe(0);
    expect(sparkleIntensity(0.07)).toBeCloseTo(1);
    expect(sparkleIntensity(0.2)).toBe(0);
    fc.assert(
      fc.property(anyT, (t) => {
        const k = sparkleIntensity(t);
        expect(k).toBeGreaterThanOrEqual(0);
        expect(k).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('clamps frame deltas to [0, 1/20]', () => {
    fc.assert(
      fc.property(anyT, (d) => {
        const c = clampDelta(d);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(1 / 20);
      }),
    );
  });
});
