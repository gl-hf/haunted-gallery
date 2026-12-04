import fc from 'fast-check';
import type { SeriesWithWorks } from '@/lib/data/types';
import { makeSeries, makeWork } from '@/components/gallery/testFixtures';
import {
  createRig,
  keyAction,
  nextYawForKey,
  setDragging,
  setFocus,
  setReduced,
  startPush,
  stepRig,
  stepSeriesYaw,
  unfocus,
  walkBy,
} from './controls';
import { TAU, angleToSeriesIndex, layoutHall, nearestItem, wrapAngle } from './layout';

function hall(counts: number[]): SeriesWithWorks[] {
  return counts.map((n, s) =>
    makeSeries({
      id: `s-${s}`,
      slug: `series-${s}`,
      title: `Series ${s}`,
      works: Array.from({ length: n }, (_, i) => makeWork({ slug: `w-${s}-${i}`, id: `w-${s}-${i}`, seriesId: `s-${s}` })),
    }),
  );
}

const layout = layoutHall(hall([4, 3, 5]));
const items = layout.items;

describe('nextYawForKey', () => {
  it('ArrowRight / ArrowLeft go to the next / previous painting in that direction', () => {
    const yaw = items[1].angle;
    const right = nextYawForKey('ArrowRight', yaw, layout)!;
    const left = nextYawForKey('ArrowLeft', yaw, layout)!;
    expect(right).toBeGreaterThan(yaw);
    expect(left).toBeLessThan(yaw);
    expect(right).toBeCloseTo(items[2].angle);
    expect(left).toBeCloseTo(items[0].angle);
  });

  it('wraps from the last painting to the first while still turning right', () => {
    const last = items[items.length - 1].angle;
    const next = nextYawForKey('ArrowRight', last, layout)!;
    expect(next).toBeGreaterThan(last);
    expect(wrapAngle(next)).toBeCloseTo(items[0].angle);
  });

  it('PageDown / PageUp step whole series and wrap', () => {
    const start = items[0].angle;
    const down = nextYawForKey('PageDown', start, layout)!;
    expect(angleToSeriesIndex(down, layout.seriesArcs)).toBe(1);
    const up = nextYawForKey('PageUp', start, layout)!;
    expect(angleToSeriesIndex(up, layout.seriesArcs)).toBe(2);
    expect(up).toBeLessThan(start);
  });

  it('ignores other keys and empty halls', () => {
    expect(nextYawForKey('a', 0, layout)).toBeNull();
    expect(nextYawForKey('ArrowRight', 0, layoutHall([]))).toBeNull();
  });

  it('property: stepping lands on a painting and turns in the key direction', () => {
    fc.assert(
      fc.property(fc.double({ min: -30, max: 30, noNaN: true }), fc.constantFrom('ArrowRight', 'ArrowLeft', 'PageDown', 'PageUp'), (yaw, key) => {
        const next = nextYawForKey(key, yaw, layout)!;
        const dir = key === 'ArrowRight' || key === 'PageDown' ? 1 : -1;
        expect(Math.sign(next - yaw) === dir || Math.abs(next - yaw) < 1e-9).toBe(true);
        expect(Math.abs(next - yaw)).toBeLessThan(TAU);
        const i = nearestItem(wrapAngle(next), items);
        expect(wrapAngle(next)).toBeCloseTo(items[i].angle, 6);
      }),
    );
  });

  it('property: series steps visit every series in order', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: items.length - 1 }), (start) => {
        let yaw = items[start].angle;
        const seen: number[] = [];
        for (let k = 0; k < layout.seriesArcs.length; k++) {
          yaw = stepSeriesYaw(yaw, 1, layout)!;
          seen.push(angleToSeriesIndex(yaw, layout.seriesArcs));
        }
        expect([...seen].sort()).toEqual([0, 1, 2]);
      }),
    );
  });
});

describe('keyAction', () => {
  it('Enter looks closer at the facing painting, then opens it', () => {
    expect(keyAction('Enter', { yaw: items[2].angle, focusIndex: -1 }, layout)).toEqual({ type: 'focus', index: 2 });
    expect(keyAction('Enter', { yaw: items[2].angle, focusIndex: 2 }, layout)).toEqual({ type: 'open', index: 2 });
  });

  it('Escape steps back only while focused; arrows move the focus while focused', () => {
    expect(keyAction('Escape', { yaw: 0, focusIndex: -1 }, layout)).toBeNull();
    expect(keyAction('Escape', { yaw: 0, focusIndex: 1 }, layout)).toEqual({ type: 'unfocus' });
    expect(keyAction('ArrowLeft', { yaw: 0, focusIndex: 0 }, layout)).toEqual({ type: 'focus', index: items.length - 1 });
    expect(keyAction('ArrowRight', { yaw: items[0].angle, focusIndex: -1 }, layout)).toMatchObject({ type: 'walk' });
  });
});

describe('rig', () => {
  it('property: damping converges to the target without overshoot', () => {
    fc.assert(
      fc.property(fc.double({ min: -10, max: 10, noNaN: true }), fc.double({ min: -10, max: 10, noNaN: true }), (from, to) => {
        const rig = createRig(from);
        walkBy(rig, to - from);
        const target = rig.targetYaw;
        let prev = rig.yaw;
        for (let i = 0; i < 600; i++) {
          stepRig(rig, 1 / 60);
          // never passes the target, approaches monotonically
          if (rig.yaw !== target) expect(Math.sign(rig.yaw - target)).toBe(Math.sign(from - target));
          if (Math.abs(rig.yaw - target) > 0) expect(Math.abs(rig.yaw - target)).toBeLessThanOrEqual(Math.abs(prev - target));
          prev = rig.yaw;
        }
        expect(stepRig(rig, 1 / 60)).toBe(false);
        expect(rig.yaw).toBe(rig.targetYaw);
      }),
      { numRuns: 40 },
    );
  });

  it('inertia after a drag carries on, decays and settles', () => {
    const rig = createRig(0);
    setDragging(rig, true);
    setDragging(rig, false, 2);
    let moving = true;
    let t = 0;
    while (moving && t < 20) {
      moving = stepRig(rig, 1 / 60);
      t += 1 / 60;
    }
    expect(moving).toBe(false);
    expect(rig.yaw).toBeGreaterThan(0.3);
  });

  it('focus flies closer; unfocus steps back; reduced motion cuts instantly', () => {
    const rig = createRig(0);
    setFocus(rig, 3, layout);
    expect(stepRig(rig, 1 / 60)).toBe(true);
    expect(rig.closer).toBeGreaterThan(0);
    expect(rig.closer).toBeLessThan(1);
    expect(wrapAngle(rig.targetYaw)).toBeCloseTo(items[3].angle);
    unfocus(rig);
    expect(rig.focusFrom).toBe(3);

    const reduced = createRig(0, { push: 0 });
    setReduced(reduced, true);
    setFocus(reduced, 2, layout);
    expect(reduced.closer).toBe(1);
    expect(reduced.yaw).toBe(reduced.targetYaw);
    startPush(reduced);
    expect(stepRig(reduced, 1 / 60)).toBe(false);
    expect(reduced.push).toBe(1);
  });

  it('the reveal push runs once over ~1.2 s', () => {
    const rig = createRig(0, { push: 0 });
    startPush(rig);
    for (let i = 0; i < 60; i++) stepRig(rig, 1 / 60);
    expect(rig.push).toBeGreaterThan(0.7);
    expect(rig.push).toBeLessThan(1);
    for (let i = 0; i < 30; i++) stepRig(rig, 1 / 60);
    expect(rig.push).toBe(1);
    expect(rig.pushing).toBe(false);
  });
});
