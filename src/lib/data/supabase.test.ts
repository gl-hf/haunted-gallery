import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseRepository, mapArtworkRow, mapSeriesRow, type ArtworkRow, type SeriesRow } from './supabase';

const seriesRow: SeriesRow = {
  id: '11111111-1111-4111-8111-111111111111',
  slug: 'kiro-2026-crew-of-spirits',
  title: 'Kiro 2026: Crew of Spirits',
  overline: 'ERA 03 — 2026',
  year: 2026,
  description: 'Crew.',
  sort_order: 2,
  created_at: '2026-01-01T00:00:00Z',
};

const artworkRow = (over: Partial<ArtworkRow> = {}): ArtworkRow => ({
  id: '22222222-2222-4222-8222-222222222222',
  series_id: seriesRow.id,
  slug: 'crew-of-spirits',
  title: 'Crew of Spirits',
  description: 'Five ghosts.',
  author: 'The Kiro Crew',
  year: 2026,
  tags: ['Crew', 'boat', 'crew'],
  image_url: 'https://x.supabase.co/storage/v1/object/public/artworks/seed/crew-of-spirits.webp',
  thumb_url: 'https://x.supabase.co/storage/v1/object/public/artworks/seed/crew-of-spirits-thumb.webp',
  blink_url: null,
  width: 1600,
  height: 1200,
  sort_order: 0,
  is_secret: false,
  created_at: '2026-01-02T00:00:00Z',
  ...over,
});

describe('row mappers', () => {
  it('mapSeriesRow converts snake_case to camelCase', () => {
    expect(mapSeriesRow(seriesRow)).toEqual({
      id: seriesRow.id,
      slug: 'kiro-2026-crew-of-spirits',
      title: 'Kiro 2026: Crew of Spirits',
      overline: 'ERA 03 — 2026',
      year: 2026,
      description: 'Crew.',
      sortOrder: 2,
    });
  });

  it('mapSeriesRow applies defaults for null columns', () => {
    expect(mapSeriesRow({ ...seriesRow, overline: null, description: null, sort_order: null })).toMatchObject({
      overline: '',
      description: '',
      sortOrder: 0,
    });
  });

  it('mapArtworkRow converts every column and normalises tags', () => {
    expect(mapArtworkRow(artworkRow({ blink_url: 'https://x/b.webp', is_secret: true }))).toEqual({
      id: '22222222-2222-4222-8222-222222222222',
      seriesId: seriesRow.id,
      slug: 'crew-of-spirits',
      title: 'Crew of Spirits',
      description: 'Five ghosts.',
      author: 'The Kiro Crew',
      year: 2026,
      tags: ['crew', 'boat'],
      imageUrl: artworkRow().image_url,
      thumbUrl: artworkRow().thumb_url,
      blinkUrl: 'https://x/b.webp',
      width: 1600,
      height: 1200,
      sortOrder: 0,
      isSecret: true,
    });
  });

  it('mapArtworkRow handles null tags/flags and rejects invalid rows', () => {
    expect(mapArtworkRow(artworkRow({ tags: null, is_secret: null, sort_order: null, description: null }))).toMatchObject({
      tags: [],
      isSecret: false,
      sortOrder: 0,
      description: '',
    });
    expect(() => mapArtworkRow(artworkRow({ slug: 'Not A Slug' }))).toThrow();
    expect(() => mapArtworkRow(artworkRow({ width: 0 }))).toThrow();
  });
});

/** Tiny in-memory stand-in for the PostgREST query builder (select/eq/order/limit, awaitable). */
function fakeClient(tables: Record<string, readonly object[]>): SupabaseClient {
  const query = (rows: readonly object[]) => {
    let current = [...rows] as Array<Record<string, unknown>>;
    const builder = {
      select: () => builder,
      eq: (col: string, value: unknown) => {
        current = current.filter((r) => r[col] === value);
        return builder;
      },
      order: (col: string) => {
        current = [...current].sort((a, b) => Number(a[col] ?? 0) - Number(b[col] ?? 0));
        return builder;
      },
      limit: (n: number) => {
        current = current.slice(0, n);
        return builder;
      },
      then: (resolve: (v: { data: unknown[]; error: null }) => unknown) => resolve({ data: current, error: null }),
    };
    return builder;
  };
  // The fake implements only what the adapter uses; the cast keeps the test free of the full client surface.
  return { from: (table: string) => query(tables[table] ?? []) } as unknown as SupabaseClient;
}

describe('createSupabaseRepository (fake client)', () => {
  const other: SeriesRow = { ...seriesRow, id: '33333333-3333-4333-8333-333333333333', slug: 'kiro-2025-first-haunting', title: 'First', sort_order: 0 };
  const rows = [
    artworkRow(),
    artworkRow({ id: 'b', slug: 'the-navigator', title: 'The Navigator', author: 'Casper Nakamura', sort_order: 1 }),
    artworkRow({ id: 'c', slug: 'the-last-spirit', title: 'The Last Spirit', is_secret: true, sort_order: 99 }),
    artworkRow({ id: 'd', series_id: other.id, slug: 'candle-for-one', title: 'Candle for One', author: 'Mira Hollow' }),
  ];
  const repo = createSupabaseRepository(fakeClient({ series: [seriesRow, other], artworks: rows }));

  it('lists series in order without secret works', async () => {
    const list = await repo.listSeries();
    expect(repo.kind).toBe('supabase');
    expect(list.map((s) => s.slug)).toEqual(['kiro-2025-first-haunting', 'kiro-2026-crew-of-spirits']);
    expect(list[1].works.map((w) => w.slug)).toEqual(['crew-of-spirits', 'the-navigator']);
  });

  it('getSeries/getArtwork hide the secret work; getSecretArtwork finds it', async () => {
    expect((await repo.getSeries('kiro-2026-crew-of-spirits'))?.works.some((w) => w.isSecret)).toBe(false);
    expect(await repo.getSeries('missing')).toBeNull();
    expect(await repo.getArtwork('the-last-spirit')).toBeNull();
    expect((await repo.getArtwork('the-navigator'))?.series.slug).toBe('kiro-2026-crew-of-spirits');
    const secret = await repo.getSecretArtwork();
    expect(secret?.artwork.slug).toBe('the-last-spirit');
    expect(secret?.series.id).toBe(seriesRow.id);
  });

  it('listArtists groups visible works by author', async () => {
    const artists = await repo.listArtists();
    expect(artists.map((a) => a.slug)).toEqual(['casper-nakamura', 'mira-hollow', 'the-kiro-crew']);
    expect(artists.flatMap((a) => a.works).some((w) => w.artwork.isSecret)).toBe(false);
  });

  it('surfaces Supabase errors', async () => {
    const broken = {
      from: () => {
        const b = { select: () => b, eq: () => b, order: () => b, limit: () => b, then: (r: (v: unknown) => unknown) => r({ data: null, error: { message: 'boom' } }) };
        return b;
      },
    } as unknown as SupabaseClient;
    await expect(createSupabaseRepository(broken).listSeries()).rejects.toThrow(/boom/);
  });
});
