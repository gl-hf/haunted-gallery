import fc from 'fast-check';
import {
  DEFAULT_FLOCK_OPTIONS,
  TRANSITIONS,
  createFlock,
  distanceTo,
  freezeFlock,
  pointerToPanorama,
  stepFlock,
  wrap,
  wrapDelta,
  type FlockCursor,
  type SheepState,
} from './flock';
import { FRAME } from './config';

const o = DEFAULT_FLOCK_OPTIONS;

const cursorArb = fc.record({
  x: fc.double({ min: -1, max: o.period + 1, noNaN: true }),
  y: fc.double({ min: -0.6, max: 0.6, noNaN: true }),
  active: fc.boolean(),
});
const stepArb = fc.record({ dt: fc.double({ min: 0.001, max: 1 / 20, noNaN: true }), cursor: cursorArb, night: fc.boolean() });
/** a run: many steps, the cursor held for a few frames at a time like a real mouse */
const runArb = fc.array(fc.tuple(stepArb, fc.integer({ min: 1, max: 30 })), { minLength: 1, maxLength: 40 });

describe('wrap helpers', () => {
  it('wrap stays in [0, period) and wrapDelta in [−period/2, period/2)', () => {
    fc.assert(
      fc.property(fc.double({ min: -100, max: 100, noNaN: true }), (x) => {
        const w = wrap(x, o.period);
        const d = wrapDelta(x, o.period);
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThan(o.period);
        expect(d).toBeGreaterThanOrEqual(-o.period / 2 - 1e-9);
        expect(d).toBeLessThan(o.period / 2 + 1e-9);
      }),
    );
  });

  it('pointerToPanorama puts the cursor inside the strip', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.double({ min: -1, max: 1, noNaN: true }),
        fc.double({ min: 0.5, max: 3, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        (x, y, aspect, shift) => {
          const out: FlockCursor = { x: 0, y: 0, active: true };
          pointerToPanorama(x, y, aspect, shift, 0, o.period, out);
          expect(out.x).toBeGreaterThanOrEqual(0);
          expect(out.x).toBeLessThan(o.period);
          expect(out.y).toBeCloseTo(y * 0.5);
        },
      ),
    );
  });
});

describe('flock', () => {
  it('keeps every sheep inside the meadow band and the strip', () => {
    fc.assert(
      fc.property(fc.integer(), runArb, (seed, run) => {
        const f = createFlock(seed);
        for (const [{ dt, cursor, night }, n] of run) {
          for (let k = 0; k < n; k++) {
            stepFlock(f, dt, cursor, night);
            for (const s of f.sheep) {
              expect(s.y).toBeGreaterThanOrEqual(o.yMin);
              expect(s.y).toBeLessThanOrEqual(o.yMax);
              expect(s.x).toBeGreaterThanOrEqual(0);
              expect(s.x).toBeLessThan(o.period);
              expect(Number.isFinite(s.x) && Number.isFinite(s.y)).toBe(true);
            }
          }
        }
      }),
      { numRuns: 60 },
    );
  });

  it('only makes valid state transitions', () => {
    fc.assert(
      fc.property(fc.integer(), runArb, (seed, run) => {
        const f = createFlock(seed);
        const prev: SheepState[] = f.sheep.map((s) => s.state);
        for (const [{ dt, cursor, night }, n] of run) {
          for (let k = 0; k < n; k++) {
            stepFlock(f, dt, cursor, night);
            f.sheep.forEach((s, i) => {
              if (s.state !== prev[i]) expect(TRANSITIONS[prev[i]]).toContain(s.state);
              prev[i] = s.state;
            });
          }
        }
      }),
      { numRuns: 60 },
    );
  });

  it('startles a calm sheep when the cursor comes within the radius', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.constantFrom<SheepState>('graze', 'walk', 'idle'),
        fc.double({ min: 0, max: Math.PI * 2, noNaN: true }),
        fc.double({ min: 0, max: 0.95, noNaN: true }),
        (seed, state, angle, r) => {
          const f = createFlock(seed, { count: 1 });
          const s = f.sheep[0];
          s.state = state;
          s.timer = 10;
          const cursor = { x: wrap(s.x + Math.cos(angle) * r * o.radius, o.period), y: s.y + Math.sin(angle) * r * o.radius, active: true };
          stepFlock(f, 1 / 60, cursor);
          expect(s.state).toBe('startled');
          expect(s.frame).toBe(FRAME.startled);
        },
      ),
    );
  });

  it('moves a startled sheep away from the cursor (distance never shrinks, grows while fleeing)', () => {
    fc.assert(
      fc.property(
        fc.integer(),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: Math.PI * 2, noNaN: true }),
        fc.double({ min: 0, max: 0.95, noNaN: true }),
        fc.double({ min: 1 / 120, max: 1 / 20, noNaN: true }),
        fc.boolean(),
        (seed, yT, angle, r, dt, night) => {
          const f = createFlock(seed, { count: 1 });
          const s = f.sheep[0];
          s.y = o.yMin + yT * (o.yMax - o.yMin);
          const cursor = { x: wrap(s.x + Math.cos(angle) * r * o.radius, o.period), y: s.y + Math.sin(angle) * r * o.radius, active: true };
          let d = distanceTo(s, cursor.x, cursor.y, o.period);
          let fled = 0;
          const steps = Math.ceil(1.6 / dt); // startled pose + the minimum flee time
          for (let k = 0; k < steps; k++) {
            stepFlock(f, dt, cursor, night);
            const nd = distanceTo(s, cursor.x, cursor.y, o.period);
            expect(nd).toBeGreaterThanOrEqual(d - 1e-12);
            if (s.state === 'flee') {
              if (fled > 0) expect(nd).toBeGreaterThan(d);
              fled++;
            }
            d = nd;
          }
          expect(fled).toBeGreaterThan(0);
          expect(d).toBeGreaterThan(o.radius);
        },
      ),
    );
  });

  it('calms down and grazes (or idles) again once the cursor is gone', () => {
    const f = createFlock(7, { count: 1 });
    const s = f.sheep[0];
    stepFlock(f, 1 / 60, { x: s.x + 0.02, y: s.y, active: true });
    expect(s.state).toBe('startled');
    const gone = { x: 0, y: 0, active: false };
    for (let k = 0; k < 20 * 4; k++) stepFlock(f, 1 / 20, gone);
    expect(['graze', 'idle', 'walk']).toContain(s.state);
  });

  it('gathers into a resting huddle at night and gets up again by day', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const f = createFlock(seed);
        const none = { x: 0, y: 0, active: false };
        for (let k = 0; k < 20 * 90; k++) stepFlock(f, 1 / 20, none, true);
        for (const s of f.sheep) {
          expect(s.state).toBe('rest');
          expect(s.frame).toBe(FRAME.rest);
          expect(distanceTo(s, s.slotX, s.slotY, o.period)).toBeLessThan(0.02);
        }
        for (let k = 0; k < 20 * 4; k++) stepFlock(f, 1 / 20, none, false);
        for (const s of f.sheep) expect(s.state).not.toBe('rest');
      }),
      { numRuns: 20 },
    );
  });

  it('is deterministic for a seed', () => {
    fc.assert(
      fc.property(fc.integer(), runArb, (seed, run) => {
        const a = createFlock(seed);
        const b = createFlock(seed);
        for (const [{ dt, cursor, night }, n] of run) {
          for (let k = 0; k < n; k++) {
            stepFlock(a, dt, cursor, night);
            stepFlock(b, dt, cursor, night);
          }
        }
        expect(a).toEqual(b);
      }),
      { numRuns: 40 },
    );
  });

  it('freezes into grazing for reduced motion', () => {
    const f = createFlock(3);
    stepFlock(f, 1 / 20, { x: f.sheep[0].x, y: f.sheep[0].y, active: true });
    freezeFlock(f);
    for (const s of f.sheep) {
      expect(s.state).toBe('graze');
      expect(s.frame).toBe(FRAME.graze0);
    }
  });
});
