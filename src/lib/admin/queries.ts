/** Read helpers for admin server pages (cookie-bound client, RLS applies). */
import type { AdminSupabase } from './auth';
import { nextSortOrder, nextSortOrderBySeries, type ArtworkSortOrderRow, type SortOrderRow } from './ordering';

export interface SeriesOptionRow {
  id: string;
  slug: string;
  title: string;
}

export async function loadSeriesOptions(supabase: AdminSupabase): Promise<SeriesOptionRow[]> {
  const { data, error } = await supabase.from('series').select('id, slug, title').order('sort_order').order('title');
  if (error) {
    console.error('[admin] load series options failed:', error.code, error.message);
    throw new Error('Could not load series.');
  }
  return (data ?? []) as SeriesOptionRow[];
}

/** Distinct author names for the artwork form's datalist. */
export async function loadAuthors(supabase: AdminSupabase): Promise<string[]> {
  const { data, error } = await supabase.from('artworks').select('author');
  if (error) return [];
  const names = new Set(((data ?? []) as { author: string }[]).map((r) => r.author.trim()).filter(Boolean));
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}

/** Default order for a new artwork, per series id (max + 1). A failed read only loses the default, so it falls back to {}. */
export async function loadNextArtworkOrders(supabase: AdminSupabase): Promise<Record<string, number>> {
  const { data, error } = await supabase.from('artworks').select('series_id, sort_order');
  if (error) {
    console.error('[admin] could not load artwork sort orders:', error.message);
    return {};
  }
  return nextSortOrderBySeries((data ?? []) as ArtworkSortOrderRow[]);
}

/** Default order for a new series (max + 1, or 0). */
export async function loadNextSeriesOrder(supabase: AdminSupabase): Promise<number> {
  const { data, error } = await supabase.from('series').select('sort_order');
  if (error) {
    console.error('[admin] could not load series sort orders:', error.message);
    return 0;
  }
  return nextSortOrder((data ?? []) as SortOrderRow[]);
}
