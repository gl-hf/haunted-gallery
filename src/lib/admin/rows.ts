/** Pure mapping between admin inputs / domain types and the snake_case Postgres rows. */
import type { Artwork, Series } from '@/lib/data/types';
import type { SeriesInput } from '@/lib/data/schemas';
import type { ArtworkFormData } from './forms';

export interface SeriesRow {
  id: string;
  slug: string;
  title: string;
  overline: string;
  year: number;
  description: string;
  sort_order: number;
}

export interface ArtworkRow {
  id: string;
  series_id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  year: number;
  tags: string[] | null;
  image_url: string;
  thumb_url: string;
  blink_url: string | null;
  width: number;
  height: number;
  sort_order: number;
  is_secret: boolean;
}

export const SERIES_COLUMNS = 'id, slug, title, overline, year, description, sort_order';
export const ARTWORK_COLUMNS =
  'id, series_id, slug, title, description, author, year, tags, image_url, thumb_url, blink_url, width, height, sort_order, is_secret';

export function seriesToRow(input: SeriesInput): Omit<SeriesRow, 'id'> {
  return {
    slug: input.slug,
    title: input.title,
    overline: input.overline,
    year: input.year,
    description: input.description,
    sort_order: input.sortOrder,
  };
}

export function artworkToRow(input: ArtworkFormData): Omit<ArtworkRow, 'id'> {
  return {
    series_id: input.seriesId,
    slug: input.slug,
    title: input.title,
    description: input.description,
    author: input.author,
    year: input.year,
    tags: input.tags,
    image_url: input.imageUrl,
    thumb_url: input.thumbUrl,
    blink_url: input.blinkUrl,
    width: input.width,
    height: input.height,
    sort_order: input.sortOrder,
    is_secret: input.isSecret,
  };
}

export function seriesFromRow(row: SeriesRow): Series {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    overline: row.overline ?? '',
    year: row.year,
    description: row.description ?? '',
    sortOrder: row.sort_order ?? 0,
  };
}

export function artworkFromRow(row: ArtworkRow): Artwork {
  return {
    id: row.id,
    seriesId: row.series_id,
    slug: row.slug,
    title: row.title,
    description: row.description ?? '',
    author: row.author,
    year: row.year,
    tags: row.tags ?? [],
    imageUrl: row.image_url,
    thumbUrl: row.thumb_url,
    blinkUrl: row.blink_url,
    width: row.width,
    height: row.height,
    sortOrder: row.sort_order ?? 0,
    isSecret: Boolean(row.is_secret),
  };
}
