import fc from 'fast-check';
import { DEFAULT_SHOOTING_STAR_OPTIONS as O, createShootingStarScheduler } from './shootingStars';

/** run with small steps and collect the start time of every star that became active */
function run(seed: number, steps: readonly number[]) {
  const s = createShootingStarScheduler(seed);
  const starts: number[] = [];
  let t = 0;
  let ok = true;
  for (const dt of steps) {
    t += dt;
    const st = s.update(t);
    if (st.progress < 0 || st.progress > 1) ok = false;
    if (st.active && starts[starts.length - 1] !== st.start) starts.push(st.start);
    if (Math.abs(Math.hypot(st.dirX, st.dirY) - 1) > 1e-9 || st.dirY >= 0) ok = false;
    if (Math.abs(st.x) > 0.5 || st.y < -0.5 || st.y > 0.5) ok = false;
  }
  return { starts, ok, end: t };
}

const steps = fc.array(fc.double({ min: 0.001, max: 0.1, noNaN: true }), { minLength: 400, maxLength: 1200 });

describe('shooting-star scheduler', () => {
  it('keeps progress in [0, 1], unit falling direction, start inside the view', () => {
    fc.assert(fc.property(fc.integer(), steps, (seed, st) => run(seed, st).ok), { numRuns: 60 });
  });

  it('spaces stars 6–15 s apart (start to start), first within 2–5 s', () => {
    fc.assert(
      fc.property(fc.integer(), steps, (seed, st) => {
        const { starts } = run(seed, st);
        if (starts.length && (starts[0] < O.firstMin || starts[0] > O.firstMax)) return false;
        for (let i = 1; i < starts.length; i++) {
          const gap = starts[i] - starts[i - 1];
          if (gap < O.minGap - 1e-9 || gap > O.maxGap + 1e-9) return false;
        }
        return true;
      }),
      { numRuns: 60 },
    );
  });

  it('shows at least 6 stars in 100 s of 30 fps frames', () => {
    const { starts } = run(7, Array.from({ length: 3000 }, () => 1 / 30));
    expect(starts.length).toBeGreaterThanOrEqual(6); // 100 s
  });

  it('is deterministic for a seed', () => {
    const a = run(42, Array.from({ length: 1500 }, () => 0.05));
    const b = run(42, Array.from({ length: 1500 }, () => 0.05));
    expect(a.starts).toEqual(b.starts);
  });

  it('does not replay missed stars after a long jump, and stays inactive at frozen time 0', () => {
    const s = createShootingStarScheduler(1);
    expect(s.update(0).active).toBe(false);
    const after = s.update(1000);
    expect(after.start).toBeGreaterThanOrEqual(1000 - after.duration);
    expect(s.update(1000.01).progress).toBeLessThanOrEqual(1);
  });

  it('recovers when the clock goes backwards', () => {
    const s = createShootingStarScheduler(3);
    s.update(50);
    const st = s.update(0);
    expect(st.active).toBe(false);
    expect(st.start).toBeGreaterThanOrEqual(O.firstMin);
  });
});
