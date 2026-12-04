/** Pure helpers for Supabase Storage keys and public URLs (bucket `artworks`). */
import { STORAGE_BUCKET } from '@/lib/supabase/env';
import { slugify } from '@/lib/data/schemas';

/** `https://x.supabase.co` -> `https://x.supabase.co/storage/v1/object/public/artworks/` */
export function storagePublicPrefix(supabaseUrl: string, bucket: string = STORAGE_BUCKET): string {
  return `${supabaseUrl.replace(/\/+$/, '')}/storage/v1/object/public/${bucket}/`;
}

export interface ArtworkObjectKeys {
  detail: string;
  thumb: string;
  blink: string;
}

/**
 * Object keys inside the `artworks` bucket: `<seriesSlug>/<artworkSlug>-<timestamp>.webp` (+ `-thumb`, `-blink`).
 * The timestamp keeps replaced images from colliding with cached public URLs.
 */
export function artworkObjectKeys(seriesSlug: string, artworkSlug: string, timestamp: number): ArtworkObjectKeys {
  const folder = slugify(seriesSlug) || 'unsorted';
  const base = `${slugify(artworkSlug) || 'artwork'}-${Math.max(0, Math.floor(timestamp))}`;
  return {
    detail: `${folder}/${base}.webp`,
    thumb: `${folder}/${base}-thumb.webp`,
    blink: `${folder}/${base}-blink.webp`,
  };
}

/** Bucket key for a public URL from our bucket, or null for anything else (seed paths, foreign hosts, traversal). */
export function storageKeyFromUrl(url: string | null | undefined, prefix: string | null): string | null {
  if (!url || !prefix || !url.startsWith(prefix)) return null;
  const raw = url.slice(prefix.length).split(/[?#]/)[0] ?? '';
  let key: string;
  try {
    key = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (!key || key.startsWith('/') || key.split('/').some((part) => part === '..' || part === '.' || part === '')) return null;
  return key;
}

/**
 * Image URLs accepted from the admin form: objects in our public bucket, or the bundled `/seed/*.webp` files
 * (works imported by `npm run seed:supabase` may keep those paths).
 */
export function isAllowedImageUrl(url: string, prefix: string | null): boolean {
  if (/^\/seed\/[a-z0-9][a-z0-9._-]*\.(webp|png|jpe?g)$/i.test(url) && !url.includes('..')) return true;
  return storageKeyFromUrl(url, prefix) !== null;
}

/** Keys of every object referenced by an artwork row that lives in our bucket. */
export function objectKeysOf(urls: (string | null | undefined)[], prefix: string | null): string[] {
  const keys = urls.map((u) => storageKeyFromUrl(u, prefix)).filter((k): k is string => k !== null);
  return Array.from(new Set(keys));
}
