import fc from 'fast-check';
import { nextOrderFor, nextSortOrder, nextSortOrderBySeries } from './ordering';

describe('nextSortOrder', () => {
  it('returns 0 for no rows and max + 1 otherwise', () => {
    expect(nextSortOrder([])).toBe(0);
    expect(nextSortOrder([{ sort_order: 0 }])).toBe(1);
    expect(nextSortOrder([{ sort_order: 4 }, { sort_order: 2 }, { sort_order: null }])).toBe(5);
  });

  it('is always greater than every order', () => {
    fc.assert(
      fc.property(fc.array(fc.nat({ max: 10_000 })), (orders) => {
        const next = nextSortOrder(orders.map((sort_order) => ({ sort_order })));
        for (const o of orders) expect(next).toBeGreaterThan(o);
        expect(next).toBe(orders.length ? Math.max(...orders) + 1 : 0);
      }),
    );
  });
});

describe('nextSortOrderBySeries', () => {
  it('groups by series', () => {
    const orders = nextSortOrderBySeries([
      { series_id: 'a', sort_order: 0 },
      { series_id: 'a', sort_order: 7 },
      { series_id: 'b', sort_order: 2 },
      { series_id: 'c', sort_order: null },
    ]);
    expect(orders).toEqual({ a: 8, b: 3 });
    expect(nextOrderFor(orders, 'a')).toBe(8);
    expect(nextOrderFor(orders, 'c')).toBe(0);
    expect(nextOrderFor(orders, null)).toBe(0);
    expect(nextOrderFor(undefined, 'a')).toBe(0);
  });

  it('matches nextSortOrder per series', () => {
    const row = fc.record({ series_id: fc.constantFrom('a', 'b', 'c'), sort_order: fc.nat({ max: 500 }) });
    fc.assert(
      fc.property(fc.array(row), (rows) => {
        const orders = nextSortOrderBySeries(rows);
        for (const id of ['a', 'b', 'c']) expect(nextOrderFor(orders, id)).toBe(nextSortOrder(rows.filter((r) => r.series_id === id)));
      }),
    );
  });
});
