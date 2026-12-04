import fc from 'fast-check';
import {
  MAX_DT,
  MAX_SWING,
  MAX_SWING_FORCE,
  PRINT_SPRING,
  ROPE_SPRING,
  catenaryParam,
  catenaryY,
  catenaryYWithParam,
  clampDt,
  nearestIndex,
  ropePoints,
  rubberBand,
  rubberBandInverse,
  stepInertia,
  stepSnap,
  stepSpring,
  swingForce,
  windNoise,
  type InertiaParams,
} from './physics';

const span = fc.double({ min: 0.5, max: 50, noNaN: true });
const ratio = fc.double({ min: 1e-4, max: 0.95, noNaN: true });

describe('catenary', () => {
  it('passes through both anchors at y = 0 and reaches −sag at the centre', () => {
    fc.assert(
      fc.property(span, ratio, (L, r) => {
        const sag = L * r;
        expect(Math.abs(catenaryY(0, L, sag))).toBeLessThanOrEqual(1e-9 * L);
        expect(Math.abs(catenaryY(L, L, sag))).toBeLessThanOrEqual(1e-9 * L);
        expect(Math.abs(catenaryY(L / 2, L, sag) + sag)).toBeLessThanOrEqual(1e-6 * L);
      }),
    );
  });

  it('is symmetric, never above the anchors between them, and lowest at the centre', () => {
    fc.assert(
      fc.property(span, ratio, fc.double({ min: 0, max: 1, noNaN: true }), (L, r, f) => {
        const sag = L * r;
        const a = catenaryParam(L, sag);
        const x = f * L;
        const y = catenaryYWithParam(x, L, a);
        expect(Math.abs(y - catenaryYWithParam(L - x, L, a))).toBeLessThanOrEqual(1e-9 * L);
        expect(y).toBeLessThanOrEqual(1e-12 * L);
        expect(y).toBeGreaterThanOrEqual(-sag - 1e-6 * L);
      }),
    );
  });

  it('keeps rising beyond the anchors and is flat for zero sag', () => {
    expect(catenaryY(-1, 10, 0.5)).toBeGreaterThan(0);
    expect(catenaryY(11, 10, 0.5)).toBeGreaterThan(0);
    expect(catenaryY(3, 10, 0)).toBe(0);
    expect(catenaryParam(10, 0)).toBe(Infinity);
  });

  it('ropePoints fills a centred, symmetric polyline', () => {
    const out = new Float32Array(33 * 3);
    const a = catenaryParam(8, 0.4);
    const n = ropePoints(out, 32, 8, a, 1, 0.03);
    expect(n).toBe(33);
    expect(out[0]).toBeCloseTo(-5);
    expect(out[32 * 3]).toBeCloseTo(5);
    expect(out[16 * 3 + 1]).toBeCloseTo(-0.4, 5); // centre
    expect(out[1]).toBeCloseTo(out[32 * 3 + 1], 5);
    expect(out[16 * 3 + 2]).toBeCloseTo(0);
    expect(out[2]).toBeLessThan(0);
  });
});

describe('print spring', () => {
  const force = fc.double({ min: -MAX_SWING_FORCE, max: MAX_SWING_FORCE, noNaN: true });
  const dt = fc.double({ min: 0, max: 2, noNaN: true }); // includes huge frames: must be clamped
  const start = fc.record({
    angle: fc.double({ min: -MAX_SWING, max: MAX_SWING, noNaN: true }),
    velocity: fc.double({ min: -6, max: 6, noNaN: true }),
  });

  it('never exceeds the swing bound for any bounded forcing and any dt', () => {
    fc.assert(
      fc.property(start, fc.array(fc.tuple(force, dt), { minLength: 1, maxLength: 200 }), (s0, steps) => {
        const s = { ...s0 };
        for (const [f, h] of steps) {
          stepSpring(s, { force: f }, PRINT_SPRING, h);
          expect(Math.abs(s.angle)).toBeLessThanOrEqual(MAX_SWING + 1e-12);
          expect(Number.isFinite(s.velocity)).toBe(true);
          expect(Math.abs(s.velocity)).toBeLessThan(50);
        }
      }),
    );
  });

  it('settles below 1e-3 within 6 s of simulated time after any bounded impulse', () => {
    fc.assert(
      fc.property(start, fc.array(force, { maxLength: 60 }), fc.boolean(), (s0, impulse, bigFrames) => {
        const s = { ...s0 };
        for (const f of impulse) stepSpring(s, { force: f }, PRINT_SPRING, 1 / 60);
        // 6 s either as 360 × 1/60 s, or as 120 oversized frames clamped to MAX_DT each
        const frames = bigFrames ? 120 : 360;
        const h = bigFrames ? 0.5 : 1 / 60;
        for (let i = 0; i < frames; i++) stepSpring(s, { force: 0 }, PRINT_SPRING, h);
        expect(Math.abs(s.angle)).toBeLessThan(1e-3);
        expect(Math.abs(s.velocity)).toBeLessThan(1e-3);
      }),
    );
  });

  it('treats a huge dt like MAX_DT (no blow-up, no tunnelling)', () => {
    const a = stepSpring({ angle: 0.1, velocity: 0 }, { force: 0 }, PRINT_SPRING, 100);
    const b = stepSpring({ angle: 0.1, velocity: 0 }, { force: 0 }, PRINT_SPRING, MAX_DT);
    expect(a).toEqual(b);
    expect(clampDt(Number.NaN)).toBe(0);
    expect(clampDt(-1)).toBe(0);
  });

  it('respects a custom limit (rope bounce)', () => {
    const s = { angle: 0, velocity: 0 };
    for (let i = 0; i < 100; i++) stepSpring(s, { force: 1000 }, ROPE_SPRING, 1 / 60);
    expect(s.angle).toBeLessThanOrEqual(ROPE_SPRING.limit! + 1e-12);
  });
});

describe('swing forcing', () => {
  it('is bounded, zero with SWAY 0, and trails the line motion', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1e4, max: 1e4, noNaN: true }),
        fc.double({ min: -1e5, max: 1e5, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1e4, noNaN: true }),
        (velocity, acceleration, sway, time) => {
          const f = swingForce({ velocity, acceleration, sway, time, seed: 3 });
          expect(Math.abs(f)).toBeLessThanOrEqual(MAX_SWING_FORCE);
          expect(swingForce({ velocity, acceleration, sway: 0, time, seed: 3 })).toBe(0);
        },
      ),
    );
    // moving right (no wind contribution beyond ±gain) pushes the bottom left
    expect(swingForce({ velocity: 8, acceleration: 0, sway: 0.5, time: 0, seed: 0 })).toBeLessThan(0);
  });

  it('wind noise stays in [−1, 1]', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), fc.integer({ min: 0, max: 100 }), (t, seed) => {
        expect(Math.abs(windNoise(t, seed))).toBeLessThanOrEqual(1 + 1e-12);
      }),
    );
  });
});

describe('line inertia', () => {
  const params = fc.record({
    friction: fc.double({ min: 0.5, max: 10, noNaN: true }),
    min: fc.double({ min: -20, max: 0, noNaN: true }),
    width: fc.double({ min: 0, max: 40, noNaN: true }),
    overscroll: fc.double({ min: 0, max: 2, noNaN: true }),
  });

  it('velocity decays monotonically and scroll stays within the soft bounds', () => {
    fc.assert(
      fc.property(
        params,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: -60, max: 60, noNaN: true }),
        fc.array(fc.double({ min: 0, max: 0.5, noNaN: true }), { minLength: 1, maxLength: 200 }),
        (p, f, v0, dts) => {
          const prm: InertiaParams = { friction: p.friction, min: p.min, max: p.min + p.width, overscroll: p.overscroll };
          const s = { scroll: p.min + f * p.width, velocity: v0 };
          let speed = Math.abs(v0);
          for (const h of dts) {
            stepInertia(s, h, prm);
            expect(Math.abs(s.velocity)).toBeLessThanOrEqual(speed + 1e-12);
            speed = Math.abs(s.velocity);
            expect(s.scroll).toBeGreaterThanOrEqual(prm.min - prm.overscroll - 1e-9);
            expect(s.scroll).toBeLessThanOrEqual(prm.max + prm.overscroll + 1e-9);
          }
        },
      ),
    );
  });

  it('comes to rest and returns inside the hard bounds', () => {
    const s = { scroll: 0, velocity: 40 };
    const prm: InertiaParams = { friction: 3.2, min: 0, max: 5, overscroll: 0.9 };
    for (let i = 0; i < 600; i++) stepInertia(s, 1 / 60, prm);
    expect(s.velocity).toBe(0);
    expect(s.scroll).toBeLessThanOrEqual(5 + 1e-3);
  });

  it('snap converges to the target', () => {
    fc.assert(
      fc.property(fc.double({ min: -10, max: 10, noNaN: true }), fc.double({ min: -20, max: 20, noNaN: true }), (x0, v0) => {
        const s = { scroll: x0, velocity: v0 };
        for (let i = 0; i < 240; i++) stepSnap(s, 2, 9, 1 / 60);
        expect(Math.abs(s.scroll - 2)).toBeLessThan(1e-3);
        expect(Math.abs(s.velocity)).toBeLessThan(1e-2);
      }),
    );
  });

  it('rubber band is identity inside, bounded outside, and invertible', () => {
    fc.assert(
      fc.property(fc.double({ min: -100, max: 100, noNaN: true }), fc.double({ min: 0.1, max: 2, noNaN: true }), (raw, over) => {
        const x = rubberBand(raw, 0, 10, over);
        expect(x).toBeGreaterThanOrEqual(-over);
        expect(x).toBeLessThanOrEqual(10 + over);
        if (raw >= 0 && raw <= 10) expect(x).toBe(raw);
        if (Math.abs(raw) < 30 && Math.abs(raw - 10) < 30) expect(rubberBandInverse(x, 0, 10, over)).toBeCloseTo(raw, 4);
      }),
    );
  });
});

describe('nearestIndex', () => {
  it('matches a linear scan', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -50, max: 50, noNaN: true }), { maxLength: 30 }), fc.double({ min: -80, max: 80, noNaN: true }), (raw, x) => {
        const pos = [...raw].sort((a, b) => a - b);
        const i = nearestIndex(pos, x);
        if (!pos.length) {
          expect(i).toBe(-1);
          return;
        }
        const best = Math.min(...pos.map((p) => Math.abs(p - x)));
        expect(Math.abs(pos[i] - x)).toBeCloseTo(best, 12);
      }),
    );
  });
});
