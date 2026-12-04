import fc from 'fast-check';
import type { AudioSourceHint } from '../../contracts';
import { planetAudio } from './audio';
import { PLANET, TURN } from './config';

const pan = fc.double({ min: -5, max: 5, noNaN: true });
const par = fc.double({ min: -1, max: 1, noNaN: true });
const aspect = fc.double({ min: 0.5, max: 2.6, noNaN: true });

describe('planetAudio', () => {
  it('writes into and returns the given object', () => {
    const out: AudioSourceHint = { pan: 0, proximity: 0 };
    expect(planetAudio(0, 0, 1.6, out)).toBe(out);
  });

  it('proximity stays in [0, 1] and pan is finite', () => {
    fc.assert(fc.property(pan, par, aspect, (p, x, a) => {
      const o = planetAudio(p, x, a, { pan: 0, proximity: 0 });
      return o.proximity >= 0 && o.proximity <= 1 && Number.isFinite(o.pan);
    }));
  });

  it('is periodic in pan (one planet per turn)', () => {
    fc.assert(fc.property(pan, aspect, fc.integer({ min: -3, max: 3 }), (p, a, k) => {
      const o1 = planetAudio(p, 0, a, { pan: 0, proximity: 0 });
      const o2 = planetAudio(p + k, 0, a, { pan: 0, proximity: 0 });
      return Math.abs(o1.proximity - o2.proximity) < 1e-6;
    }));
  });

  it('is loudest facing the planet and silent half a turn away', () => {
    const facing = planetAudio(PLANET.u, 0, 1.6, { pan: 0, proximity: 0 });
    expect(facing.proximity).toBeCloseTo(1);
    expect(facing.pan).toBeCloseTo(0);
    const behind = planetAudio(PLANET.u + 0.5, 0, 1.6, { pan: 0, proximity: 0 });
    expect(behind.proximity).toBeCloseTo(0);
    expect(Math.abs(behind.pan)).toBeGreaterThan(1); // off-screen
  });

  it('proximity falls monotonically as the view turns away from the planet', () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 0.5, noNaN: true }), fc.double({ min: 0, max: 0.5, noNaN: true }), (d1, d2) => {
      const [near, far] = d1 <= d2 ? [d1, d2] : [d2, d1];
      const a = planetAudio(PLANET.u + near, 0, 1.6, { pan: 0, proximity: 0 });
      const b = planetAudio(PLANET.u + far, 0, 1.6, { pan: 0, proximity: 0 });
      return a.proximity >= b.proximity - 1e-9;
    }));
  });

  it('at pan 0 the planet is on the right, in view (stereo 0 < pan ≤ 1 at 16:10)', () => {
    const o = planetAudio(0, 0, 1.6, { pan: 0, proximity: 0 });
    expect(o.pan).toBeCloseTo((PLANET.u * TURN) / 0.8);
    expect(o.pan).toBeGreaterThan(0);
    expect(o.pan).toBeLessThanOrEqual(1);
  });

  it('turning the view right moves the source left', () => {
    const a = planetAudio(0, 0, 1.6, { pan: 0, proximity: 0 });
    const b = planetAudio(0.01, 0, 1.6, { pan: 0, proximity: 0 });
    expect(b.pan).toBeLessThan(a.pan);
  });
});
