/** Small in-memory fixtures for component tests (not imported by app code). */
import type { Artwork, SeriesWithWorks } from '@/lib/data/types';

export function makeWork(over: Partial<Artwork> & { slug: string }): Artwork {
  return {
    id: `w-${over.slug}`,
    seriesId: 's-1',
    title: over.slug.replace(/-/g, ' '),
    description: 'A small ghost on a large wall.',
    author: 'Ada Spectre',
    year: 2025,
    tags: ['ghost'],
    imageUrl: `/seed/${over.slug}.webp`,
    thumbUrl: `/seed/${over.slug}-thumb.webp`,
    blinkUrl: null,
    width: 400,
    height: 500,
    sortOrder: 0,
    isSecret: false,
    ...over,
  };
}

export function makeSeries(over: Partial<SeriesWithWorks> & { slug: string }): SeriesWithWorks {
  return {
    id: `s-${over.slug}`,
    title: over.slug.replace(/-/g, ' '),
    overline: 'ERA 01 — 2025',
    year: 2025,
    description: 'Series description.',
    sortOrder: 0,
    works: [],
    ...over,
  };
}

export const fixtureSeries: SeriesWithWorks[] = [
  makeSeries({
    slug: 'first-haunting',
    title: 'Kiro 2025: First Haunting',
    works: [
      makeWork({ slug: 'boo', title: 'Boo', author: 'Ada Spectre' }),
      makeWork({ slug: 'peek', title: 'Peek', author: 'Bram Wisp', year: 2024 }),
    ],
  }),
  makeSeries({
    id: 's-2',
    slug: 'crew-of-spirits',
    title: 'Kiro 2026: Crew of Spirits',
    overline: 'ERA 03 — 2026',
    works: [makeWork({ slug: 'crew', title: 'The Crew', seriesId: 's-2' })],
  }),
];
