import fc from 'fast-check';
import { EYE_BLINK_MAX_MS, EYE_BLINK_MIN_MS, eyeVisibility, nextBlinkDelay, pupilOffset } from './eyesMath';

const coord = fc.double({ min: -5000, max: 5000, noNaN: true });

describe('pupilOffset', () => {
  it('property: |offset| <= maxRadius and points towards the pointer', () => {
    fc.assert(
      fc.property(coord, coord, coord, coord, fc.double({ min: 0.1, max: 50, noNaN: true }), (ex, ey, px, py, r) => {
        const o = pupilOffset({ x: ex, y: ey }, { x: px, y: py }, r);
        const len = Math.hypot(o.x, o.y);
        if (len > r + 1e-9) return false;
        const dx = px - ex;
        const dy = py - ey;
        if (Math.hypot(dx, dy) < 1e-6) return true; // direction is meaningless at sub-pixel distance
        // same direction: positive dot product (or zero length for tiny distances)
        return len === 0 || o.x * dx + o.y * dy > 0;
      }),
    );
  });

  it('is zero when the pointer sits on the eye', () => {
    expect(pupilOffset({ x: 10, y: 10 }, { x: 10, y: 10 }, 5)).toEqual({ x: 0, y: 0 });
  });

  it('approaches the full radius for far pointers', () => {
    const o = pupilOffset({ x: 0, y: 0 }, { x: 100_000, y: 0 }, 4);
    expect(o.x).toBeGreaterThan(3.9);
    expect(o.y).toBeCloseTo(0);
  });
});

describe('nextBlinkDelay', () => {
  it('property: delay in [3000, 9000] ms for any rand output', () => {
    fc.assert(
      fc.property(fc.double({ min: -1, max: 2, noNaN: true }), (v) => {
        const d = nextBlinkDelay(() => v);
        return d >= EYE_BLINK_MIN_MS && d <= EYE_BLINK_MAX_MS;
      }),
    );
  });
});

describe('eyeVisibility', () => {
  it('retreats near the pointer and shows when far', () => {
    expect(eyeVisibility(50)).toBe(0);
    expect(eyeVisibility(140)).toBe(0);
    expect(eyeVisibility(1000)).toBe(1);
    expect(eyeVisibility(280)).toBeGreaterThan(0);
    expect(eyeVisibility(280)).toBeLessThan(1);
  });
});
