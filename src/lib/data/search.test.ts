import fc from 'fast-check';
import { buildSearchIndex, filterSearch, matchRank } from './search';
import { createStaticRepository } from './static';
import type { SearchEntry } from './types';

const entry = (title: string, subtitle = '', keywords: string[] = []): SearchEntry => ({
  kind: 'artwork',
  title,
  subtitle,
  href: `/artwork/${title}`,
  keywords,
});

const matches = (e: SearchEntry, q: string) =>
  [e.title, e.subtitle, ...e.keywords].some((field) => field.toLowerCase().includes(q.trim().toLowerCase()));

describe('buildSearchIndex', () => {
  it('indexes series, visible artworks and artists with the right hrefs', async () => {
    const repo = createStaticRepository();
    const index = buildSearchIndex(await repo.listSeries(), await repo.listArtists());
    const kinds = (k: SearchEntry['kind']) => index.filter((e) => e.kind === k);

    expect(kinds('series')).toHaveLength(3);
    expect(kinds('artwork')).toHaveLength(21);
    expect(kinds('artist').length).toBeGreaterThanOrEqual(4);
    expect(index.find((e) => e.title === 'Kiro 2026: Crew of Spirits')?.href).toBe('/series/kiro-2026-crew-of-spirits');
    expect(index.find((e) => e.title === 'The Spec Reader')?.href).toBe('/artwork/the-spec-reader');
    expect(index.find((e) => e.title === 'Ada Lovespell')?.href).toBe('/artists#ada-lovespell');
    expect(index.some((e) => e.href.includes('the-last-spirit'))).toBe(false);
  });

  it('artwork entries carry author/series in the subtitle and tags as keywords', async () => {
    const repo = createStaticRepository();
    const index = buildSearchIndex(await repo.listSeries(), await repo.listArtists());
    const spec = index.find((e) => e.href === '/artwork/the-spec-reader')!;
    expect(spec.subtitle).toBe('Spectre Okafor — Kiroween 2025: Night of Specs');
    expect(spec.keywords).toEqual(expect.arrayContaining(['specs', 'moon', 'scroll']));
    expect(filterSearch(index, 'lighthouse')[0].href).toBe('/artwork/rowing-to-the-lighthouse');
  });
});

describe('filterSearch', () => {
  const entries = [
    entry('Night of Specs', 'The Kiro Crew'),
    entry('The Spec Reader', 'Spectre Okafor'),
    entry('Candle for One', 'Mira Hollow', ['specs']),
    entry('Specimen', 'x'),
  ];

  it('is case-insensitive and ranks title-prefix matches first', () => {
    expect(filterSearch(entries, 'SPEC').map((e) => e.title)).toEqual(['Specimen', 'Night of Specs', 'The Spec Reader', 'Candle for One']);
  });

  it('matches subtitles and keywords', () => {
    expect(filterSearch(entries, 'hollow').map((e) => e.title)).toEqual(['Candle for One']);
    expect(filterSearch(entries, 'zzz')).toEqual([]);
  });

  it('returns everything for an empty or blank query, and honours the limit', () => {
    expect(filterSearch(entries, '   ')).toHaveLength(4);
    expect(filterSearch(entries, 'spec', 2)).toHaveLength(2);
  });

  const word = fc.stringMatching(/^[A-Za-z]{1,6}$/);
  const arbEntry = fc
    .record({ title: fc.array(word, { minLength: 1, maxLength: 4 }), subtitle: fc.array(word, { maxLength: 3 }), keywords: fc.array(word, { maxLength: 3 }) })
    .map((r) => entry(r.title.join(' '), r.subtitle.join(' '), r.keywords));

  it('property: every result contains the query, and nothing matching is dropped', () => {
    fc.assert(
      fc.property(fc.array(arbEntry, { maxLength: 25 }), fc.stringMatching(/^[A-Za-z]{1,3}$/), (list, query) => {
        const results = filterSearch(list, query);
        for (const r of results) expect(matches(r, query)).toBe(true);
        expect(results).toHaveLength(list.filter((e) => matches(e, query)).length);
      }),
    );
  });

  it('property: title-prefix matches come before every other match, ranks never decrease', () => {
    fc.assert(
      fc.property(fc.array(arbEntry, { maxLength: 25 }), fc.stringMatching(/^[A-Za-z]{1,3}$/), (list, query) => {
        const q = query.toLowerCase();
        const ranks = filterSearch(list, query).map((r) => matchRank(r, q));
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
        const firstNonPrefix = ranks.findIndex((r) => r !== 0);
        if (firstNonPrefix >= 0) expect(ranks.slice(firstNonPrefix).includes(0)).toBe(false);
      }),
    );
  });
});
