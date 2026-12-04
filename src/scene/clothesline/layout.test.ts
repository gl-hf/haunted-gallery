import fc from 'fast-check';
import { catenaryParam } from './physics';
import {
  ANCHOR_Y,
  HALF_H,
  MIN_GAP,
  PX,
  REVEAL_STAGGER_S,
  SPACING,
  ghostSpots,
  linePositions,
  printSize,
  printTilt,
  revealTotal,
  ropeHeightAt,
  ropeSpan,
  staggeredProgress,
} from './layout';

const DEG = Math.PI / 180;

describe('clothesline layout', () => {
  it('matches the reference measurements at 1440×834', () => {
    const { span, sag } = ropeSpan(1440 / 834);
    expect(span / PX).toBeCloseTo(1440, 6);
    expect(sag / PX).toBeCloseTo(68, 6);
    const a = catenaryParam(span, sag);
    // rope at the screen edges is 122px below the canvas top, 190px at the centre
    expect((HALF_H - ropeHeightAt(-span / 2, span, a)) / PX).toBeCloseTo(122, 4);
    expect((HALF_H - ropeHeightAt(0, span, a)) / PX).toBeCloseTo(190, 4);
    const portrait = printSize(1280, 1600);
    expect(portrait.h / PX).toBeGreaterThan(350);
    expect(portrait.h / PX).toBeLessThan(390);
    const landscape = printSize(1600, 1200);
    expect(landscape.w / PX).toBeGreaterThan(370);
    expect(landscape.w / PX).toBeLessThan(400);
  });

  it('spaces prints at ≥ 423px and never lets neighbours overlap', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 1, max: 4000 }), fc.integer({ min: 1, max: 4000 })), { maxLength: 30 }), (dims) => {
        const sizes = dims.map(([w, h]) => printSize(w, h));
        const pos = linePositions(sizes);
        expect(pos).toHaveLength(sizes.length);
        for (let i = 1; i < pos.length; i++) {
          expect(pos[i] - pos[i - 1]).toBeGreaterThanOrEqual(SPACING - 1e-9);
          expect(pos[i] - pos[i - 1] - (sizes[i - 1].w + sizes[i].w) / 2).toBeGreaterThanOrEqual(MIN_GAP - 1e-9);
        }
      }),
    );
  });

  it('tilts every print by a stable 1°…3°', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), (i) => {
        const t = printTilt(i);
        expect(t).toBe(printTilt(i));
        expect(Math.abs(t)).toBeGreaterThanOrEqual(1 * DEG - 1e-12);
        expect(Math.abs(t)).toBeLessThanOrEqual(3 * DEG + 1e-12);
      }),
    );
    const signs = new Set(Array.from({ length: 12 }, (_, i) => Math.sign(printTilt(i))));
    expect(signs.size).toBe(2);
  });

  it('staggers the reveal by index and finishes every print at p = 1', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 40 }), fc.double({ min: 0, max: 1, noNaN: true }), (n, p) => {
        for (let i = 0; i < n; i++) {
          const v = staggeredProgress(p, i, n);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
          if (i > 0) expect(v).toBeLessThanOrEqual(staggeredProgress(p, i - 1, n));
          expect(staggeredProgress(1, i, n)).toBe(1);
        }
      }),
    );
    expect(revealTotal(7)).toBeCloseTo(2.6 + 6 * REVEAL_STAGGER_S);
  });

  it('puts ghost spots between prints, below the rope, facing the camera', () => {
    const sizes = [printSize(4, 5), printSize(4, 3), printSize(4, 5), printSize(4, 5)];
    const pos = linePositions(sizes);
    const { span, sag } = ropeSpan(1.6);
    const spots = ghostSpots(pos, sizes, span, catenaryParam(span, sag));
    expect(spots).toHaveLength(3);
    spots.forEach((s, i) => {
      expect(s.position[0]).toBeGreaterThan(pos[i]);
      expect(s.position[0]).toBeLessThan(pos[i + 1]);
      expect(s.position[1]).toBeLessThan(ANCHOR_Y);
      expect(s.normal).toEqual([0, 0, 1]);
    });
    expect(spots.map((s) => s.side)).toEqual(['right', 'left', 'right']);
    expect(ghostSpots([0], [sizes[0]], span, catenaryParam(span, sag))).toHaveLength(2);
  });
});
