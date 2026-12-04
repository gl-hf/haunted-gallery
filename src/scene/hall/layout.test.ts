import fc from 'fast-check';
import type { Artwork, SeriesWithWorks } from '@/lib/data/types';
import {
  HALL,
  TAU,
  WALK,
  angleToSeriesIndex,
  angularDistance,
  ghostSpots,
  hallWorks,
  layoutHall,
  nearestItem,
  paintingSize,
  revealSchedule,
  scrollDeltaToAngle,
  scrollToAngle,
  SCROLL_PX_PER_TURN,
  shortestAngle,
  staggeredProgress,
  turnTowards,
  wrapAngle,
  writeFocusPose,
  writeWalkPose,
} from './layout';

function work(i: number, s: number, width: number, height: number, isSecret = false): Artwork {
  return {
    id: `a-${s}-${i}`,
    seriesId: `s-${s}`,
    slug: `work-${s}-${i}`,
    title: `Work ${i}`,
    description: '',
    author: 'Ada',
    year: 2025,
    tags: [],
    imageUrl: '',
    thumbUrl: '',
    blinkUrl: null,
    width,
    height,
    sortOrder: i,
    isSecret,
  };
}

function seriesOf(dims: [number, number][][]): SeriesWithWorks[] {
  return dims.map((works, s) => ({
    id: `s-${s}`,
    slug: `series-${s}`,
    title: `Series ${s}`,
    overline: `ERA ${s}`,
    year: 2025,
    description: '',
    sortOrder: s,
    works: works.map(([w, h], i) => work(i, s, w, h)),
  }));
}

const dimsArb = fc.tuple(fc.integer({ min: 200, max: 4000 }), fc.integer({ min: 200, max: 4000 }));
/** 1–8 series, 1–80 works in total (some series may be empty). */
const hallArb = fc
  .array(fc.array(dimsArb, { minLength: 0, maxLength: 10 }), { minLength: 1, maxLength: 8 })
  .filter((s) => {
    const n = s.reduce((a, w) => a + w.length, 0);
    return n >= 1 && n <= 80;
  })
  .map(seriesOf);

const EPS = 1e-9;

describe('layoutHall', () => {
  it('lays out the seed-like hall in order with the minimum radius or more', () => {
    const series = seriesOf([
      [[1280, 1600], [1600, 1200], [1280, 1600]],
      [[1600, 1200]],
      [[1280, 1600], [1280, 1600]],
    ]);
    const layout = layoutHall(series);
    expect(layout.items.map((i) => i.slug)).toEqual(hallWorks(series).map((w) => w.artwork.slug));
    expect(layout.radius).toBeGreaterThanOrEqual(HALL.minRadius);
    expect(layout.seriesArcs.map((a) => a.seriesIndex)).toEqual([0, 1, 2]);
    expect(layout.totalArc).toBeCloseTo(TAU);
  });

  it('skips secret works and empty series; empty input gives an empty layout', () => {
    const series = seriesOf([[[1000, 1000]], [], [[800, 1000]]]);
    series[2].works.push(work(9, 2, 800, 1000, true));
    const layout = layoutHall(series);
    expect(layout.items).toHaveLength(2);
    expect(layout.seriesArcs.map((a) => a.seriesIndex)).toEqual([0, 2]);
    expect(layoutHall([]).items).toEqual([]);
    expect(layoutHall([]).totalArc).toBe(0);
  });

  it('normalises paintings to 1.6–2.2 units tall', () => {
    fc.assert(
      fc.property(dimsArb, ([w, h]) => {
        const p = paintingSize(w, h);
        expect(p.width).toBeLessThanOrEqual(HALL.maxPaintingWidth + EPS);
        if (w / h <= HALL.maxPaintingWidth / HALL.minPaintingHeight) expect(p.height).toBeGreaterThanOrEqual(HALL.minPaintingHeight - EPS);
        expect(p.height).toBeLessThanOrEqual(HALL.maxPaintingHeight + EPS);
        expect(p.width / p.height).toBeCloseTo(w / h, 9);
      }),
    );
  });

  it('property: niches (incl. margins) never overlap and all angles are in [0, 2π)', () => {
    fc.assert(
      fc.property(hallArb, (series) => {
        const { items, radius } = layoutHall(series);
        for (const it of items) {
          expect(it.angle).toBeGreaterThanOrEqual(0);
          expect(it.angle).toBeLessThan(TAU);
          expect(it.nicheHalfArc).toBeLessThan(it.halfArc);
        }
        expect(items.reduce((s, it) => s + it.halfArc * 2, 0)).toBeLessThanOrEqual(TAU + 1e-7);
        // pairwise: angular distance between centres ≥ sum of half extents (extents are disjoint)
        for (let i = 0; i < items.length; i++) {
          for (let j = i + 1; j < items.length; j++) {
            const d = angularDistance(items[i].angle, items[j].angle);
            expect(d + 1e-7).toBeGreaterThanOrEqual(items[i].halfArc + items[j].halfArc);
          }
        }
        expect(radius).toBeGreaterThanOrEqual(HALL.minRadius);
      }),
    );
  });

  it('property: every painting faces the centre (normal · position < 0, unit normal)', () => {
    fc.assert(
      fc.property(hallArb, (series) => {
        for (const it of layoutHall(series).items) {
          const [x, , z] = it.position;
          const [nx, ny, nz] = it.normal;
          expect(nx * x + nz * z).toBeLessThan(0);
          expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1, 9);
          // rotationY turns the plane's +Z normal onto `normal`
          expect(Math.sin(it.rotationY)).toBeCloseTo(nx, 9);
          expect(Math.cos(it.rotationY)).toBeCloseTo(nz, 9);
        }
      }),
    );
  });

  it('property: series arcs tile the circle in order and contain their items', () => {
    fc.assert(
      fc.property(hallArb, (series) => {
        const { seriesArcs, items } = layoutHall(series);
        expect(seriesArcs[0].start).toBe(0);
        expect(seriesArcs[seriesArcs.length - 1].end).toBe(TAU);
        for (let k = 1; k < seriesArcs.length; k++) expect(seriesArcs[k].start).toBeCloseTo(seriesArcs[k - 1].end, 9);
        for (const it of items) {
          const arc = seriesArcs.find((a) => a.seriesIndex === it.seriesIndex)!;
          expect(it.angle).toBeGreaterThan(arc.start);
          expect(it.angle).toBeLessThan(arc.end);
        }
      }),
    );
  });
});

describe('angles', () => {
  it('property: angleToSeriesIndex agrees with the arcs', () => {
    fc.assert(
      fc.property(hallArb, fc.double({ min: 0, max: 1, noNaN: true }), fc.nat(), fc.integer({ min: -3, max: 3 }), (series, u, pick, turns) => {
        const { seriesArcs } = layoutHall(series);
        const arc = seriesArcs[pick % seriesArcs.length];
        const span = arc.end - arc.start;
        const angle = arc.start + span * (0.001 + u * 0.998) + turns * TAU;
        expect(angleToSeriesIndex(angle, seriesArcs)).toBe(arc.seriesIndex);
        expect(angleToSeriesIndex(arc.center, seriesArcs)).toBe(arc.seriesIndex);
      }),
    );
    expect(angleToSeriesIndex(1, [])).toBe(-1);
  });

  it('property: scrollToAngle wraps into [0, 2π) and is monotonic within a period', () => {
    const period = (arc: number) => (SCROLL_PX_PER_TURN * TAU) / arc;
    fc.assert(
      fc.property(
        fc.double({ min: -1e6, max: 1e6, noNaN: true }),
        fc.double({ min: 0.5, max: TAU, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (scroll, arc, u1, u2) => {
          const a = scrollToAngle(scroll, arc);
          expect(a).toBeGreaterThanOrEqual(0);
          expect(a).toBeLessThan(TAU);
          // one period later we are back at the same angle
          expect(angularDistance(scrollToAngle(scroll + period(arc), arc), a)).toBeLessThan(1e-6);
          // monotonic inside [0, period)
          const [lo, hi] = u1 < u2 ? [u1, u2] : [u2, u1];
          if (hi - lo > 1e-6 && hi < 0.999) {
            expect(scrollToAngle(lo * period(arc), arc)).toBeLessThan(scrollToAngle(hi * period(arc), arc));
          }
        },
      ),
    );
  });

  it('property: scroll deltas compose like absolute scroll positions', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e5, max: 1e5, noNaN: true }), fc.double({ min: -1e4, max: 1e4, noNaN: true }), (s, d) => {
        const viaDelta = wrapAngle(scrollToAngle(s, TAU) + scrollDeltaToAngle(d, TAU));
        expect(angularDistance(viaDelta, scrollToAngle(s + d, TAU))).toBeLessThan(1e-6);
        if (Math.abs(d) > 1e-3) expect(Math.sign(scrollDeltaToAngle(d, TAU))).toBe(Math.sign(d));
      }),
    );
  });

  it('shortestAngle and turnTowards', () => {
    expect(shortestAngle(0.1, TAU - 0.1)).toBeCloseTo(-0.2);
    expect(shortestAngle(TAU - 0.1, 0.1)).toBeCloseTo(0.2);
    fc.assert(
      fc.property(fc.double({ min: -50, max: 50, noNaN: true }), fc.double({ min: 0, max: TAU, noNaN: true }), (yaw, dest) => {
        const right = turnTowards(yaw, dest, 1);
        const left = turnTowards(yaw, dest, -1);
        expect(right).toBeGreaterThanOrEqual(yaw - 1e-9);
        expect(left).toBeLessThanOrEqual(yaw + 1e-9);
        expect(angularDistance(wrapAngle(right), dest)).toBeLessThan(1e-6);
        expect(angularDistance(wrapAngle(left), dest)).toBeLessThan(1e-6);
        expect(Math.abs(turnTowards(yaw, dest, 0) - yaw)).toBeLessThanOrEqual(Math.PI + 1e-9);
      }),
    );
  });

  it('nearestItem picks the closest centre (with wrap-around)', () => {
    const { items } = layoutHall(seriesOf([[[1000, 1000], [1000, 1000], [1000, 1000]]]));
    items.forEach((it, i) => expect(nearestItem(it.angle + TAU, items)).toBe(i));
    expect(nearestItem(0, [])).toBe(-1);
  });
});

describe('camera poses', () => {
  it('property: the walking camera stays inside the room and looks at the facing wall', () => {
    fc.assert(
      fc.property(hallArb, fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (series, yaw, push) => {
        const { radius } = layoutHall(series);
        const pos = { x: 0, y: 0, z: 0 };
        const target = { x: 0, y: 0, z: 0 };
        writeWalkPose(yaw, radius, push, pos, target);
        expect(Math.hypot(pos.x, pos.z)).toBeLessThan(radius - 0.5);
        expect(Math.hypot(target.x, target.z)).toBeCloseTo(radius * 0.98, 6);
        expect(target.y).toBe(WALK.lookHeight);
        // the target lies in the yaw direction
        expect(angularDistance(Math.atan2(target.x, -target.z), wrapAngle(yaw))).toBeLessThan(1e-6);
      }),
    );
  });

  it('the reveal push starts ~15% further back', () => {
    const p0 = { x: 0, y: 0, z: 0 };
    const p1 = { x: 0, y: 0, z: 0 };
    const t = { x: 0, y: 0, z: 0 };
    writeWalkPose(0.4, 10, 0, p0, t);
    writeWalkPose(0.4, 10, 1, p1, t);
    const d0 = Math.hypot(p0.x - t.x, p0.y - t.y, p0.z - t.z);
    const d1 = Math.hypot(p1.x - t.x, p1.y - t.y, p1.z - t.z);
    expect(d0 / d1).toBeCloseTo(1 + WALK.push, 6);
  });

  it('the look-closer pose stands in front of the painting along its normal', () => {
    const { items, radius } = layoutHall(seriesOf([[[1280, 1600], [1600, 1200]]]));
    for (const it of items) {
      const pos = { x: 0, y: 0, z: 0 };
      const target = { x: 0, y: 0, z: 0 };
      writeFocusPose(it, 1440 / 834, pos, target);
      const dx = pos.x - target.x;
      const dz = pos.z - target.z;
      const d = Math.hypot(dx, dz);
      expect(dx / d).toBeCloseTo(it.normal[0], 6);
      expect(dz / d).toBeCloseTo(it.normal[2], 6);
      expect(Math.hypot(pos.x, pos.z)).toBeLessThan(radius);
    }
  });
});

describe('reveal schedule', () => {
  it('staggers paintings ≤ 45 ms apart, nearest first, and every surface finishes at global 1', () => {
    const { items } = layoutHall(seriesOf([Array.from({ length: 21 }, () => [1280, 1600] as [number, number])]));
    const sched = revealSchedule(items, items[4].angle, 2.6);
    expect(sched.items[4]).toBeCloseTo(0.3);
    const sorted = [...sched.items].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i] - sorted[i - 1]).toBeLessThanOrEqual(0.045 + 1e-9);
    for (const d of [sched.room, sched.niches, ...sched.items]) {
      expect(staggeredProgress(1, sched.total, d, sched.duration)).toBe(1);
      expect(staggeredProgress(0, sched.total, d, sched.duration)).toBe(0);
    }
  });

  it('property: staggered progress is in [0, 1] and monotonic in global progress', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1.2, noNaN: true }), (a, b, delay) => {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const p = (g: number) => staggeredProgress(g, 2.6 + 1.2, delay, 2.6);
        expect(p(lo)).toBeGreaterThanOrEqual(0);
        expect(p(hi)).toBeLessThanOrEqual(1);
        expect(p(lo)).toBeLessThanOrEqual(p(hi));
      }),
    );
  });
});

describe('ghostSpots', () => {
  it('gives one spot beside every painting with an inward normal', () => {
    const layout = layoutHall(seriesOf([[[1280, 1600], [1600, 1200], [1000, 1000]]]));
    const spots = ghostSpots(layout);
    expect(spots.map((s) => s.side)).toEqual(['right', 'left', 'top']);
    spots.forEach((s, i) => {
      const it = layout.items[i];
      expect(s.normal).toEqual([it.normal[0], 0, it.normal[2]]);
      const [x, , z] = s.position;
      const dist = Math.hypot(x - it.position[0], z - it.position[2]);
      expect(dist).toBeLessThanOrEqual(it.width / 2 + 0.05);
    });
  });
});
