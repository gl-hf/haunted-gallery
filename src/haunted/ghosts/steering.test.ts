import fc from 'fast-check';
import { fleeStep, fleeVelocity } from './steering';

const coord = fc.double({ min: -4000, max: 4000, noNaN: true });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('fleeVelocity', () => {
  it('property: moving along it strictly increases the distance to the cursor', () => {
    fc.assert(
      fc.property(coord, coord, coord, coord, fc.double({ min: 0.5, max: 2000, noNaN: true }), fc.double({ min: 0.001, max: 0.1, noNaN: true }), (gx, gy, cx, cy, speed, dt) => {
        const g = { x: gx, y: gy };
        const c = { x: cx, y: cy };
        fc.pre(dist(g, c) > 1e-3);
        const v = fleeVelocity(g, c, speed);
        const next = { x: g.x + v.x * dt, y: g.y + v.y * dt };
        return dist(next, c) > dist(g, c);
      }),
    );
  });

  it('property: has magnitude `speed`', () => {
    fc.assert(
      fc.property(coord, coord, coord, coord, fc.double({ min: 0.1, max: 500, noNaN: true }), (gx, gy, cx, cy, speed) => {
        const v = fleeVelocity({ x: gx, y: gy }, { x: cx, y: cy }, speed);
        return Math.abs(Math.hypot(v.x, v.y) - speed) < 1e-6 * speed;
      }),
    );
  });

  it('escapes upwards when ghost and cursor coincide', () => {
    expect(fleeVelocity({ x: 3, y: 3 }, { x: 3, y: 3 }, 10)).toEqual({ x: 0, y: -10 });
  });
});

describe('fleeStep', () => {
  it('property: distance grows for any wobble when speed·dt > 0', () => {
    fc.assert(
      fc.property(
        coord,
        coord,
        coord,
        coord,
        fc.double({ min: 1, max: 2000, noNaN: true }),
        fc.double({ min: 0.001, max: 0.1, noNaN: true }),
        fc.double({ min: -20, max: 20, noNaN: true }),
        (gx, gy, cx, cy, speed, dt, wobble) => {
          const g = { x: gx, y: gy };
          const c = { x: cx, y: cy };
          return dist(fleeStep(g, c, speed, dt, wobble), c) > dist(g, c);
        },
      ),
    );
  });
});
