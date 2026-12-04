import fc from 'fast-check';
import { BLINK_MAX_INTERVAL_MS, BLINK_MIN_INTERVAL_MS, BLINK_MS, blinkSchedule } from './blink';

describe('blinkSchedule', () => {
  it('property: every interval lies in [4000, 12000] ms', () => {
    fc.assert(
      fc.property(fc.string(), fc.integer({ min: 1, max: 40 }), (seed, n) => {
        const s = blinkSchedule(seed, n);
        return s.length === n && s.every((v) => v >= BLINK_MIN_INTERVAL_MS && v <= BLINK_MAX_INTERVAL_MS);
      }),
    );
  });

  it('is deterministic per seed', () => {
    expect(blinkSchedule('portrait-a', 10)).toEqual(blinkSchedule('portrait-a', 10));
  });

  it('property: different seeds give different sequences', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (a, b) => {
        fc.pre(a !== b);
        return blinkSchedule(a, 6).join() !== blinkSchedule(b, 6).join();
      }),
    );
  });

  it('blinks last 120 ms', () => {
    expect(BLINK_MS).toBe(120);
  });
});
