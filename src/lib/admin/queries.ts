/** Read helpers for admin server pages (cookie-bound client, RLS applies). */
import type { AdminSupabase } from './auth';

export interface SeriesOptionRow {
  id: string;
  slug: string;
  title: string;
}

export async function loadSeriesOptions(supabase: AdminSupabase): Promise<SeriesOptionRow[]> {
  const { data, error } = await supabase.from('series').select('id, slug, title').order('sort_order').order('title');
  if (error) throw new Error('Could not load series.');
  return (data ?? []) as SeriesOptionRow[];
}

/** Distinct author names for the artwork form's datalist. */
export async function loadAuthors(supabase: AdminSupabase): Promise<string[]> {
  const { data, error } = await supabase.from('artworks').select('author');
  if (error) return [];
  const names = new Set(((data ?? []) as { author: string }[]).map((r) => r.author.trim()).filter(Boolean));
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}
