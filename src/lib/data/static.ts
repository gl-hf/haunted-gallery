/**
 * Static adapter: serves the bundled seed (seed/seed.json + public/seed/*). Always available, no network.
 * Also exports the pure assembly helpers shared with the Supabase adapter.
 */
import seed from '../../../seed/seed.json';
import { seedSchema, slugify, type SeedData } from './schemas';
import type { Artist, Artwork, ArtworkWithSeries, Repository, Series, SeriesWithWorks } from './types';

/** Sorts by sortOrder, then title, without mutating the input. */
export function byOrder<T extends { sortOrder: number; title: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
}

/** Series (ordered) with their non-secret works (ordered). Works whose series is missing are dropped. */
export function assembleSeries(series: readonly Series[], artworks: readonly Artwork[]): SeriesWithWorks[] {
  const visible = byOrder(artworks.filter((a) => !a.isSecret));
  return byOrder(series).map((s) => ({ ...s, works: visible.filter((a) => a.seriesId === s.id) }));
}

/** Authors grouped with their non-secret works, ordered by name; works keep series order then work order. */
export function groupArtists(seriesWithWorks: readonly SeriesWithWorks[]): Artist[] {
  const bySlug = new Map<string, Artist>();
  for (const s of seriesWithWorks) {
    const { works, ...series } = s;
    for (const artwork of works) {
      const slug = slugify(artwork.author);
      let artist = bySlug.get(slug);
      if (!artist) {
        artist = { name: artwork.author, slug, works: [] };
        bySlug.set(slug, artist);
      }
      artist.works.push({ artwork, series });
    }
  }
  return [...bySlug.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Builds a read-only repository over in-memory data (used by the static adapter and tests). */
export function createMemoryRepository(data: SeedData, kind: Repository['kind'] = 'static'): Repository {
  const seriesById = new Map(data.series.map((s) => [s.id, s]));
  const assembled = assembleSeries(data.series, data.artworks);

  const withSeries = (artwork: Artwork): ArtworkWithSeries | null => {
    const series = seriesById.get(artwork.seriesId);
    return series ? { artwork: { ...artwork, tags: [...artwork.tags] }, series: { ...series } } : null;
  };
  // Hand out copies so callers can never mutate the shared seed.
  const copySeries = (s: SeriesWithWorks): SeriesWithWorks => ({ ...s, works: s.works.map((w) => ({ ...w, tags: [...w.tags] })) });

  return {
    kind,
    async listSeries() {
      return assembled.map(copySeries);
    },
    async getSeries(slug) {
      const found = assembled.find((s) => s.slug === slug);
      return found ? copySeries(found) : null;
    },
    async getArtwork(slug) {
      const artwork = data.artworks.find((a) => a.slug === slug && !a.isSecret);
      return artwork ? withSeries(artwork) : null;
    },
    async getSecretArtwork() {
      const artwork = byOrder(data.artworks).find((a) => a.isSecret);
      return artwork ? withSeries(artwork) : null;
    },
    async listArtists() {
      return groupArtists(assembled.map(copySeries));
    },
  };
}

let parsed: SeedData | null = null;

/** The validated seed, parsed once per process. */
export function loadSeed(): SeedData {
  parsed ??= seedSchema.parse(seed);
  return parsed;
}

export function createStaticRepository(): Repository {
  return createMemoryRepository(loadSeed(), 'static');
}
