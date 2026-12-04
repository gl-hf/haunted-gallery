import fc from 'fast-check';
import { makeSeries, makeWork } from '@/components/gallery/testFixtures';
import { NICHE_GRID, buildNicheGeometry, buildPlacardGeometry, nicheHalfWidth, placardAtlasGrid, placardCenter } from './geometry';
import { HALL, layoutHall } from './layout';

function layoutOf(dims: [number, number][]) {
  return layoutHall([
    makeSeries({ slug: 's', works: dims.map(([width, height], i) => makeWork({ slug: `w${i}`, id: `w${i}`, width, height })) }),
  ]);
}

const dimsArb = fc.array(fc.tuple(fc.integer({ min: 300, max: 3000 }), fc.integer({ min: 300, max: 3000 })), { minLength: 1, maxLength: 30 });

describe('buildNicheGeometry', () => {
  it('property: every vertex lies on the inset wall, inside its niche, with UVs in [0, 1]', () => {
    fc.assert(
      fc.property(dimsArb, (dims) => {
        const layout = layoutOf(dims);
        const { positions, uvs, indices } = buildNicheGeometry(layout);
        const { cols, rectRows, archRows } = NICHE_GRID;
        const per = (cols + 1) * (rectRows + archRows + 1);
        expect(positions.length).toBe(per * layout.items.length * 3);
        const rho = layout.radius - HALL.nicheInset;
        for (let v = 0; v < positions.length / 3; v++) {
          const x = positions[v * 3];
          const y = positions[v * 3 + 1];
          const z = positions[v * 3 + 2];
          // Float32 storage: ~1e-6 relative precision
          expect(Math.abs(Math.hypot(x, z) - rho)).toBeLessThan(1e-4);
          const item = layout.items[Math.floor(v / per)];
          expect(y).toBeGreaterThanOrEqual(HALL.nicheBase - 1e-5);
          expect(y).toBeLessThanOrEqual(HALL.nicheBase + item.nicheHeight + 1e-5);
          const u = uvs[v * 2];
          const t = uvs[v * 2 + 1];
          expect(u).toBeGreaterThanOrEqual(-1e-6);
          expect(u).toBeLessThanOrEqual(1 + 1e-6);
          expect(t).toBeGreaterThanOrEqual(-1e-6);
          expect(t).toBeLessThanOrEqual(1 + 1e-6);
        }
        for (const i of indices) expect(i).toBeLessThan(positions.length / 3);
      }),
      { numRuns: 30 },
    );
    // ~9 s alone (tens of thousands of expect calls); the 5 s default times out under full-suite load.
  }, 30_000);

  it('nicheHalfWidth is straight below the arch and a semicircle above', () => {
    const item = { nicheWidth: 2, nicheHeight: 4 };
    expect(nicheHalfWidth(item, 0)).toBe(1);
    expect(nicheHalfWidth(item, 3)).toBe(1);
    expect(nicheHalfWidth(item, 3.5)).toBeCloseTo(Math.sqrt(0.75));
    expect(nicheHalfWidth(item, 4)).toBe(0);
  });

  it('the painting fits inside the straight part of its niche', () => {
    const layout = layoutOf([[1280, 1600], [1600, 1200], [3000, 600]]);
    for (const it of layout.items) {
      const top = it.position[1] + it.height / 2 - HALL.nicheBase;
      expect(top).toBeLessThanOrEqual(it.nicheHeight - it.nicheWidth / 2);
      expect(it.width).toBeLessThan(it.nicheWidth);
    }
  });
});

describe('buildPlacardGeometry', () => {
  it('one quad per painting, below its lower-right corner, with atlas UVs per cell', () => {
    const layout = layoutOf(Array.from({ length: 8 }, () => [1280, 1600] as [number, number]));
    const { positions, uvs, indices } = buildPlacardGeometry(layout);
    expect(positions.length).toBe(8 * 4 * 3);
    expect(indices.length).toBe(8 * 6);
    const grid = placardAtlasGrid(8);
    expect(grid).toEqual({ cols: 6, rows: 2 });
    layout.items.forEach((it, i) => {
      const [, cy] = placardCenter(it);
      expect(cy + HALL.placardHeight / 2).toBeLessThan(it.position[1] - it.height / 2);
      const us = [0, 1, 2, 3].map((c) => uvs[(i * 4 + c) * 2]);
      expect(Math.min(...us)).toBeCloseTo((i % 6) / 6);
      expect(Math.max(...us)).toBeCloseTo(((i % 6) + 1) / 6);
    });
  });
});
