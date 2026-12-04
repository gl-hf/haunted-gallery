/**
 * Domain types shared by the site, the 3D scenes and the admin.
 * CONTRACT FILE: other modules depend on these shapes. Change with care.
 */

export interface Series {
  id: string;
  slug: string;
  title: string;
  /** Small mono caps line shown above the title in the hall, e.g. "ERA 01 — 2025". */
  overline: string;
  year: number;
  description: string;
  sortOrder: number;
}

export interface Artwork {
  id: string;
  seriesId: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  year: number;
  tags: string[];
  /** Detail image (~2048px long edge, WebP). */
  imageUrl: string;
  /** Texture/thumbnail (~512px long edge, WebP). Used for 3D textures and grids. */
  thumbUrl: string;
  /** Optional "eyes closed" variant of thumbUrl used for blinking portraits in haunted mode. */
  blinkUrl: string | null;
  width: number;
  height: number;
  sortOrder: number;
  /** Secret works are hidden from every list and only shown on /secret after the ghost hunt. */
  isSecret: boolean;
}

export interface SeriesWithWorks extends Series {
  works: Artwork[];
}

export interface ArtworkWithSeries {
  artwork: Artwork;
  series: Series;
}

export interface Artist {
  name: string;
  slug: string;
  works: ArtworkWithSeries[];
}

export interface SearchEntry {
  kind: 'series' | 'artwork' | 'artist';
  title: string;
  subtitle: string;
  href: string;
  keywords: string[];
}

/** Read-only data access used by public pages. Both adapters implement it. */
export interface Repository {
  readonly kind: 'static' | 'supabase';
  /** All series ordered by sortOrder, each with its non-secret works ordered by sortOrder. */
  listSeries(): Promise<SeriesWithWorks[]>;
  /** One series with non-secret works, or null. */
  getSeries(slug: string): Promise<SeriesWithWorks | null>;
  /** A non-secret artwork with its series, or null. Secret works return null here. */
  getArtwork(slug: string): Promise<ArtworkWithSeries | null>;
  /** The secret artwork (first one with isSecret), or null. */
  getSecretArtwork(): Promise<ArtworkWithSeries | null>;
  /** Authors grouped with their non-secret works, ordered by name. */
  listArtists(): Promise<Artist[]>;
}
