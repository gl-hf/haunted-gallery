import fc from 'fast-check';
import { isUniqueViolation, MAX_YEAR, parseArtworkForm, parseSeriesForm, SLUG_TAKEN_MESSAGE, slugTakenResult, splitTags } from './forms';
import { storagePublicPrefix } from './storage';

const PREFIX = storagePublicPrefix('https://demo.supabase.co');
const SERIES_ID = '6f1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b';
const ARTWORK_ID = '11111111-2222-4333-8444-555555555555';

function fd(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const validSeries = {
  title: 'Night of Specs',
  slug: 'night-of-specs',
  overline: 'ERA 02 — 2025',
  year: '2025',
  description: 'Spirits that follow the spec.',
  sortOrder: '2',
};

const validArtwork = {
  seriesId: SERIES_ID,
  title: 'The Watcher',
  slug: 'the-watcher',
  author: 'Ada Ghost',
  year: '2025',
  description: 'It looks back.',
  tags: 'spooky, Ghost ,  kiro, ghost',
  sortOrder: '3',
  imageUrl: `${PREFIX}night-of-specs/the-watcher-1.webp`,
  thumbUrl: `${PREFIX}night-of-specs/the-watcher-1-thumb.webp`,
  blinkUrl: '',
  width: '1600',
  height: '2000',
};

describe('parseSeriesForm', () => {
  it('parses a valid series', () => {
    const r = parseSeriesForm(fd(validSeries));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.id).toBeNull();
    expect(r.data).toEqual({
      title: 'Night of Specs',
      slug: 'night-of-specs',
      overline: 'ERA 02 — 2025',
      year: 2025,
      description: 'Spirits that follow the spec.',
      sortOrder: 2,
    });
  });

  it('keeps a valid id and defaults sort order to 0', () => {
    const r = parseSeriesForm(fd({ ...validSeries, id: SERIES_ID, sortOrder: '' }));
    expect(r.ok && r.id).toBe(SERIES_ID);
    expect(r.ok && r.data.sortOrder).toBe(0);
  });

  it('rejects a malformed id', () => {
    const r = parseSeriesForm(fd({ ...validSeries, id: "1' or 1=1" }));
    expect(r.ok).toBe(false);
  });

  it('reports field errors for missing title and bad slug', () => {
    const r = parseSeriesForm(fd({ ...validSeries, title: '  ', slug: 'Bad Slug!' }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.result.fieldErrors?.title).toEqual(['Title is required']);
    expect(r.result.fieldErrors?.slug?.[0]).toMatch(/lowercase/);
  });

  it('requires a slug', () => {
    const r = parseSeriesForm(fd({ ...validSeries, slug: '' }));
    expect(!r.ok && r.result.fieldErrors?.slug).toEqual(['Slug is required']);
  });

  it.each(['1899', String(MAX_YEAR + 1), 'abc', '', '2025.5'])('rejects year %s', (year) => {
    const r = parseSeriesForm(fd({ ...validSeries, year }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.result.fieldErrors?.year?.[0]).toMatch(/between 1900 and/);
  });

  it.each(['1900', String(MAX_YEAR)])('accepts boundary year %s', (year) => {
    expect(parseSeriesForm(fd({ ...validSeries, year })).ok).toBe(true);
  });

  it('rejects negative sort order', () => {
    const r = parseSeriesForm(fd({ ...validSeries, sortOrder: '-1' }));
    expect(!r.ok && r.result.fieldErrors?.sortOrder).toEqual(['Use a whole number, 0 or more']);
  });

  it('never throws on arbitrary input', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.constantFrom('title', 'slug', 'year', 'sortOrder', 'overline', 'id'), fc.string()), (fields) => {
        const r = parseSeriesForm(fd(fields));
        expect(typeof r.ok).toBe('boolean');
      }),
    );
  });
});

describe('parseArtworkForm', () => {
  it('parses a valid artwork with normalised tags', () => {
    const r = parseArtworkForm(fd(validArtwork), PREFIX);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.tags).toEqual(['spooky', 'ghost', 'kiro']);
    expect(r.data).toMatchObject({
      seriesId: SERIES_ID,
      year: 2025,
      sortOrder: 3,
      isSecret: false,
      blinkUrl: null,
      width: 1600,
      height: 2000,
    });
  });

  it('reads the secret checkbox and an id', () => {
    const r = parseArtworkForm(fd({ ...validArtwork, isSecret: 'on', id: ARTWORK_ID }), PREFIX);
    expect(r.ok && r.data.isSecret).toBe(true);
    expect(r.ok && r.id).toBe(ARTWORK_ID);
  });

  it('accepts bundled seed paths', () => {
    const r = parseArtworkForm(fd({ ...validArtwork, imageUrl: '/seed/the-watcher.webp', thumbUrl: '/seed/the-watcher-thumb.webp' }), PREFIX);
    expect(r.ok).toBe(true);
  });

  it('requires an image', () => {
    const r = parseArtworkForm(fd({ ...validArtwork, imageUrl: '', thumbUrl: '' }), PREFIX);
    expect(!r.ok && r.result.fieldErrors?.image).toEqual(['Choose an image']);
  });

  it('rejects images outside the bucket', () => {
    const r = parseArtworkForm(fd({ ...validArtwork, imageUrl: 'https://evil.example/x.webp' }), PREFIX);
    expect(!r.ok && r.result.fieldErrors?.image?.[0]).toMatch(/gallery storage/);
    const b = parseArtworkForm(fd({ ...validArtwork, blinkUrl: `${PREFIX}../secret.webp` }), PREFIX);
    expect(!b.ok && b.result.fieldErrors?.blink?.[0]).toMatch(/gallery storage/);
  });

  it('accepts URLs already stored on the edited row', () => {
    const legacy = 'https://legacy.example/old.webp';
    const fields = { ...validArtwork, imageUrl: legacy, thumbUrl: legacy };
    expect(parseArtworkForm(fd(fields), PREFIX).ok).toBe(false);
    expect(parseArtworkForm(fd(fields), PREFIX, [legacy]).ok).toBe(true);
  });

  it('requires dimensions with the image', () => {
    const r = parseArtworkForm(fd({ ...validArtwork, width: '', height: '0' }), PREFIX);
    expect(!r.ok && r.result.fieldErrors?.image?.[0]).toMatch(/dimensions/);
  });

  it('requires author, title and a series', () => {
    const r = parseArtworkForm(fd({ ...validArtwork, author: '', title: '', seriesId: 'nope' }), PREFIX);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.result.fieldErrors?.author).toEqual(['Author is required']);
    expect(r.result.fieldErrors?.title).toEqual(['Title is required']);
    expect(r.result.fieldErrors?.seriesId).toEqual(['Choose a series']);
  });

  it('limits tags to 12 and 32 characters', () => {
    const many = Array.from({ length: 13 }, (_, i) => `t${i}`).join(',');
    const r = parseArtworkForm(fd({ ...validArtwork, tags: many }), PREFIX);
    expect(!r.ok && r.result.fieldErrors?.tags).toEqual(['Use at most 12 tags']);
    const long = parseArtworkForm(fd({ ...validArtwork, tags: 'x'.repeat(33) }), PREFIX);
    expect(!long.ok && long.result.fieldErrors?.tags).toEqual(['Each tag can be at most 32 characters']);
  });

  it('rejects year out of bounds and bad slug', () => {
    const r = parseArtworkForm(fd({ ...validArtwork, year: '3000', slug: '-bad-' }), PREFIX);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.result.fieldErrors?.year?.[0]).toMatch(/between/);
    expect(r.result.fieldErrors?.slug?.length).toBe(1);
  });
});

describe('helpers', () => {
  it('splitTags drops empties', () => {
    expect(splitTags(' a, ,b ,, c ')).toEqual(['a', 'b', 'c']);
    expect(splitTags('')).toEqual([]);
  });

  it('detects unique violations', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
    expect(isUniqueViolation({ code: '23503' })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(slugTakenResult().fieldErrors?.slug).toEqual([SLUG_TAKEN_MESSAGE]);
  });
});
