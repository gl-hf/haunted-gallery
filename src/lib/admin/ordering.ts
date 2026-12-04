/** Pure helpers for default sort orders: a new item goes after the last one. */

export interface SortOrderRow {
  sort_order: number | null;
}

export interface ArtworkSortOrderRow extends SortOrderRow {
  series_id: string;
}

/** max(sort_order) + 1, or 0 when there are no rows (or none with a valid order). */
export function nextSortOrder(rows: readonly SortOrderRow[]): number {
  let max = -1;
  for (const r of rows) if (typeof r.sort_order === 'number' && Number.isInteger(r.sort_order) && r.sort_order > max) max = r.sort_order;
  return max + 1;
}

/** Per series: max(sort_order) + 1. Series without works are absent; use `nextOrderFor` to read with the 0 default. */
export function nextSortOrderBySeries(rows: readonly ArtworkSortOrderRow[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (typeof r.sort_order !== 'number' || !Number.isInteger(r.sort_order)) continue;
    out[r.series_id] = Math.max(out[r.series_id] ?? 0, r.sort_order + 1);
  }
  return out;
}

export function nextOrderFor(orders: Readonly<Record<string, number>> | undefined, seriesId: string | null | undefined): number {
  return (seriesId && orders?.[seriesId]) || 0;
}
