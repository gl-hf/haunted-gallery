import fc from 'fast-check';
import {
  chooseOneShot,
  nextOneShotDelay,
  OFF_CUTOFF_CLOSED,
  OFF_CUTOFF_OPEN,
  ONE_SHOT_MAX_MS,
  ONE_SHOT_MIN_MS,
  sourceTargets,
  WATERFALL_CURVE,
} from './policy';

describe('nextOneShotDelay', () => {
  it('is always within [8000, 30000] ms, whatever rand returns', () => {
    fc.assert(
      fc.property(fc.oneof(fc.double({ min: 0, max: 1, maxExcluded: true }), fc.double()), (r) => {
        const d = nextOneShotDelay(() => r);
        expect(d).toBeGreaterThanOrEqual(ONE_SHOT_MIN_MS);
        expect(d).toBeLessThanOrEqual(ONE_SHOT_MAX_MS);
        expect(ONE_SHOT_MIN_MS).toBe(8000);
        expect(ONE_SHOT_MAX_MS).toBe(30000);
      }),
    );
  });

  it('spans the range (monotonic in rand)', () => {
    expect(nextOneShotDelay(() => 0)).toBe(8000);
    expect(nextOneShotDelay(() => 0.999999)).toBe(30000);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (a, b) => {
        if (a <= b) expect(nextOneShotDelay(() => a)).toBeLessThanOrEqual(nextOneShotDelay(() => b));
      }),
    );
  });
});

describe('chooseOneShot', () => {
  const weights = { eagle: 0.3, birds: 0.45, gust: 0.25, owl: 0 };

  it('only returns keys with a positive weight', () => {
    fc.assert(
      fc.property(fc.double(), (r) => {
        const k = chooseOneShot(weights, r);
        expect(k).not.toBeNull();
        expect(weights[k!]).toBeGreaterThan(0);
      }),
    );
  });

  it('picks proportionally to the weights', () => {
    const counts: Record<string, number> = { eagle: 0, birds: 0, gust: 0, owl: 0 };
    const n = 10000;
    for (let i = 0; i < n; i++) counts[chooseOneShot(weights, (i + 0.5) / n)!]++;
    expect(counts.eagle / n).toBeCloseTo(0.3, 2);
    expect(counts.birds / n).toBeCloseTo(0.45, 2);
    expect(counts.gust / n).toBeCloseTo(0.25, 2);
    expect(counts.owl).toBe(0);
  });

  it('returns null when nothing has weight', () => {
    expect(chooseOneShot({ a: 0, b: -1, c: Number.NaN }, 0.4)).toBeNull();
  });
});

describe('sourceTargets', () => {
  const hint = fc.record({
    pan: fc.double({ min: -4, max: 4, noNaN: true }),
    proximity: fc.double({ min: -1, max: 2, noNaN: true }),
  });

  it('waterfall: cutoff = 600 + 6000·p, gain = 0.15 + 0.85·p, pan clamped to ±1', () => {
    fc.assert(
      fc.property(hint, (h) => {
        const t = sourceTargets(h, WATERFALL_CURVE);
        const p = Math.min(1, Math.max(0, h.proximity));
        expect(t.proximity).toBeCloseTo(p);
        expect(t.cutoff).toBeCloseTo(600 + 6000 * p);
        expect(t.gain).toBeCloseTo(0.15 + 0.85 * p);
        expect(Math.abs(t.pan)).toBeLessThanOrEqual(1);
        expect(t.offCutoff).toBeLessThanOrEqual(OFF_CUTOFF_OPEN + 1e-6);
        expect(t.offCutoff).toBeGreaterThanOrEqual(OFF_CUTOFF_CLOSED - 1e-6);
      }),
    );
  });

  it('closes the off-screen low-pass only beyond |pan| > 1, more the further out', () => {
    expect(sourceTargets({ pan: 0.9, proximity: 1 }, WATERFALL_CURVE).offCutoff).toBeCloseTo(OFF_CUTOFF_OPEN);
    const a = sourceTargets({ pan: 1.3, proximity: 1 }, WATERFALL_CURVE).offCutoff;
    const b = sourceTargets({ pan: -1.8, proximity: 1 }, WATERFALL_CURVE).offCutoff;
    expect(a).toBeLessThan(OFF_CUTOFF_OPEN);
    expect(b).toBeLessThan(a);
    expect(sourceTargets({ pan: 3, proximity: 1 }, WATERFALL_CURVE).offCutoff).toBeCloseTo(OFF_CUTOFF_CLOSED);
    expect(sourceTargets({ pan: -2.5, proximity: 1 }, WATERFALL_CURVE).pan).toBe(-1);
  });

  it('null / garbage hints mean far away, centred', () => {
    for (const h of [null, { pan: Number.NaN, proximity: Number.POSITIVE_INFINITY }]) {
      const t = sourceTargets(h, WATERFALL_CURVE);
      expect(t).toMatchObject({ pan: 0, proximity: 0, gain: 0.15, cutoff: 600 });
    }
  });

  it('writes into the given object (no allocation on the hot path)', () => {
    const out = { pan: 0, proximity: 0, gain: 0, cutoff: 0, offCutoff: 0 };
    expect(sourceTargets({ pan: 0.5, proximity: 0.5 }, WATERFALL_CURVE, out)).toBe(out);
  });
});
