/** Pure helpers for scripts/seed-supabase.ts (kept separate so they can be unit-tested without network). */
import type { Artwork, Series } from '../../src/lib/data/types';

/**
 * Minimal .env parser: KEY=VALUE per line, `#` comments, optional `export `, single/double quotes.
 * Not a full dotenv implementation; good enough for `.env.local`.
 */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2) {
      value = value.slice(1, -1);
      if (quote === '"') value = value.replace(/\\n/g, '\n');
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[match[1]] = value;
  }
  return out;
}

/** Copies parsed values into `env` without overriding variables that are already set. */
export function applyEnv(parsed: Record<string, string>, env: Record<string, string | undefined> = process.env): void {
  for (const [key, value] of Object.entries(parsed)) {
    if (env[key] === undefined || env[key] === '') env[key] = value;
  }
}

/** "/seed/foo.webp" -> "seed/foo.webp" (object path inside the bucket). */
export function storagePathFor(localUrl: string): string {
  return localUrl.replace(/^\/+/, '');
}

export interface SeriesInsert {
  slug: string;
  title: string;
  overline: string;
  year: number;
  description: string;
  sort_order: number;
}

export interface ArtworkInsert {
  series_id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  year: number;
  tags: string[];
  image_url: string;
  thumb_url: string;
  blink_url: string | null;
  width: number;
  height: number;
  sort_order: number;
  is_secret: boolean;
}

/** Domain Series -> row payload (no id: Postgres generates uuids, upserts match on slug). */
export function seriesToRow(s: Series): SeriesInsert {
  return { slug: s.slug, title: s.title, overline: s.overline, year: s.year, description: s.description, sort_order: s.sortOrder };
}

/** Domain Artwork -> row payload with the real series uuid and image URLs resolved by `publicUrl`. */
export function artworkToRow(a: Artwork, seriesUuid: string, publicUrl: (localUrl: string) => string): ArtworkInsert {
  return {
    series_id: seriesUuid,
    slug: a.slug,
    title: a.title,
    description: a.description,
    author: a.author,
    year: a.year,
    tags: a.tags,
    image_url: publicUrl(a.imageUrl),
    thumb_url: publicUrl(a.thumbUrl),
    blink_url: a.blinkUrl ? publicUrl(a.blinkUrl) : null,
    width: a.width,
    height: a.height,
    sort_order: a.sortOrder,
    is_secret: a.isSecret,
  };
}
