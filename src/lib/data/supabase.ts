/**
 * Supabase adapter: public read through RLS with the anon key. No cookies, so it also works during static generation.
 * Rows are snake_case in Postgres; they are mapped to the camelCase domain types and validated with zod.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseEnv } from '../supabase/env';
import { artworkSchema, seriesSchema } from './schemas';
import { assembleSeries, byOrder, groupArtists } from './static';
import type { Artwork, ArtworkWithSeries, Repository, Series } from './types';

export interface SeriesRow {
  id: string;
  slug: string;
  title: string;
  overline: string | null;
  year: number;
  description: string | null;
  sort_order: number | null;
  created_at?: string;
}

export interface ArtworkRow {
  id: string;
  series_id: string;
  slug: string;
  title: string;
  description: string | null;
  author: string;
  year: number;
  tags: string[] | null;
  image_url: string;
  thumb_url: string;
  blink_url: string | null;
  width: number;
  height: number;
  sort_order: number | null;
  is_secret: boolean | null;
  created_at?: string;
}

export const SERIES_COLUMNS = 'id, slug, title, overline, year, description, sort_order';
export const ARTWORK_COLUMNS =
  'id, series_id, slug, title, description, author, year, tags, image_url, thumb_url, blink_url, width, height, sort_order, is_secret';

/** snake_case row -> validated Series. Nullable columns fall back to schema defaults. */
export function mapSeriesRow(row: SeriesRow): Series {
  return seriesSchema.parse({
    id: row.id,
    slug: row.slug,
    title: row.title,
    overline: row.overline ?? undefined,
    year: row.year,
    description: row.description ?? undefined,
    sortOrder: row.sort_order ?? undefined,
  });
}

/** snake_case row -> validated Artwork. */
export function mapArtworkRow(row: ArtworkRow): Artwork {
  return artworkSchema.parse({
    id: row.id,
    seriesId: row.series_id,
    slug: row.slug,
    title: row.title,
    description: row.description ?? undefined,
    author: row.author,
    year: row.year,
    tags: row.tags ?? undefined,
    imageUrl: row.image_url,
    thumbUrl: row.thumb_url,
    blinkUrl: row.blink_url,
    width: row.width,
    height: row.height,
    sortOrder: row.sort_order ?? undefined,
    isSecret: row.is_secret ?? undefined,
  });
}

/** Unwraps a Supabase response, turning errors into thrown exceptions with context. */
function unwrap<T>(result: { data: T | null; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Supabase: failed to load ${what}: ${result.error.message}`);
  if (result.data === null) throw new Error(`Supabase: no data for ${what}`);
  return result.data;
}

export function createSupabaseRepository(client?: SupabaseClient): Repository {
  let db = client ?? null;
  const getDb = (): SupabaseClient => {
    if (db) return db;
    const env = supabaseEnv();
    if (!env) throw new Error('Supabase is not configured (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).');
    db = createClient(env.url, env.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      // Abort a hanging socket so the public site can fall back to the static seed (see fallback.ts).
      global: { fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(4000) }) },
    });
    return db;
  };

  const loadSeries = async (): Promise<Series[]> =>
    unwrap(await getDb().from('series').select(SERIES_COLUMNS).order('sort_order'), 'series').map((r) => mapSeriesRow(r as SeriesRow));

  const loadPublicArtworks = async (): Promise<Artwork[]> =>
    unwrap(await getDb().from('artworks').select(ARTWORK_COLUMNS).eq('is_secret', false).order('sort_order'), 'artworks').map((r) =>
      mapArtworkRow(r as ArtworkRow),
    );

  const seriesById = async (id: string): Promise<Series | null> => {
    const row = unwrap(await getDb().from('series').select(SERIES_COLUMNS).eq('id', id).limit(1), 'series')[0];
    return row ? mapSeriesRow(row as SeriesRow) : null;
  };

  const withSeries = async (artwork: Artwork): Promise<ArtworkWithSeries | null> => {
    const series = await seriesById(artwork.seriesId);
    return series ? { artwork, series } : null;
  };

  const listSeries = async () => {
    const [series, artworks] = await Promise.all([loadSeries(), loadPublicArtworks()]);
    return assembleSeries(series, artworks);
  };

  return {
    kind: 'supabase',
    listSeries,
    async getSeries(slug) {
      const row = unwrap(await getDb().from('series').select(SERIES_COLUMNS).eq('slug', slug).limit(1), 'series')[0];
      if (!row) return null;
      const series = mapSeriesRow(row as SeriesRow);
      const works = unwrap(
        await getDb().from('artworks').select(ARTWORK_COLUMNS).eq('series_id', series.id).eq('is_secret', false).order('sort_order'),
        'artworks',
      ).map((r) => mapArtworkRow(r as ArtworkRow));
      return { ...series, works: byOrder(works) };
    },
    async getArtwork(slug) {
      const row = unwrap(await getDb().from('artworks').select(ARTWORK_COLUMNS).eq('slug', slug).eq('is_secret', false).limit(1), 'artwork')[0];
      return row ? withSeries(mapArtworkRow(row as ArtworkRow)) : null;
    },
    async getSecretArtwork() {
      const row = unwrap(
        await getDb().from('artworks').select(ARTWORK_COLUMNS).eq('is_secret', true).order('sort_order').order('created_at').limit(1),
        'secret artwork',
      )[0];
      return row ? withSeries(mapArtworkRow(row as ArtworkRow)) : null;
    },
    async listArtists() {
      return groupArtists(await listSeries());
    },
  };
}
