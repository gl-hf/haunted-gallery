import fc from 'fast-check';
import { TURN } from './config';
import { audioHint, featureScreenX, layerShift, wrapSigned } from './panorama';

describe('meadow panorama', () => {
  it('wrapSigned stays in [−0.5, 0.5) and is periodic', () => {
    fc.assert(
      fc.property(fc.double({ min: -50, max: 50, noNaN: true }), fc.integer({ min: -5, max: 5 }), (v, k) => {
        const w = wrapSigned(v);
        expect(w).toBeGreaterThanOrEqual(-0.5);
        expect(w).toBeLessThan(0.5);
        expect(wrapSigned(v + k)).toBeCloseTo(w, 9);
      }),
    );
  });

  it('a feature is at the same place for pan and pan + 1 (seamless wrap)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (phase, pan) => {
        const a = featureScreenX(phase, layerShift(pan, 0, 0, 1.6));
        const b = featureScreenX(phase, layerShift(pan + 1, 0, 0, 1.6));
        expect(Math.abs(a - b) < 1e-9 || Math.abs(Math.abs(a - b) - TURN) < 1e-9).toBe(true);
      }),
    );
  });

  it('audio proximity is 1 at the centre, 0 far off-screen, and pan follows x', () => {
    const out = { pan: 0, proximity: 0 };
    expect(audioHint(0, 1.6, 0.1, out).proximity).toBe(1);
    expect(audioHint(3, 1.6, 0.1, out).proximity).toBe(0);
    fc.assert(
      fc.property(fc.double({ min: -4, max: 4, noNaN: true }), fc.double({ min: 0.5, max: 2.6, noNaN: true }), (x, aspect) => {
        audioHint(x, aspect, 0.1, out);
        expect(out.proximity).toBeGreaterThanOrEqual(0);
        expect(out.proximity).toBeLessThanOrEqual(1);
        expect(Math.sign(out.pan)).toBe(Math.sign(x));
      }),
    );
  });
});
