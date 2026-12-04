import fc from 'fast-check';
import { artworkSchema, parseTags, seriesSchema, slugify, slugSchema, tagsSchema, yearSchema } from './schemas';

const validArtwork = {
  id: 'a-1',
  seriesId: 's-1',
  slug: 'a-work',
  title: 'A Work',
  author: 'Ada Lovespell',
  year: 2025,
  imageUrl: '/seed/a.webp',
  thumbUrl: '/seed/a-thumb.webp',
  width: 1280,
  height: 1600,
};

describe('slugSchema', () => {
  it.each(['kiro-2025', 'a', 'the-last-spirit', 'abc123'])('accepts %s', (slug) => {
    expect(slugSchema.safeParse(slug).success).toBe(true);
  });

  it.each(['', 'Upper-Case', 'double--dash', '-leading', 'trailing-', 'with space', 'under_score', 'ü-ml', 'x'.repeat(81)])(
    'rejects %j',
    (slug) => {
      expect(slugSchema.safeParse(slug).success).toBe(false);
    },
  );

  it('accepts everything slugify produces from non-empty ascii words', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9 _.,!-]{0,40}[A-Za-z0-9][A-Za-z0-9 _.,!-]{0,30}$/), (input) => {
        expect(slugSchema.safeParse(slugify(input)).success).toBe(true);
      }),
    );
  });
});

describe('yearSchema', () => {
  it('accepts plausible years and numeric strings', () => {
    expect(yearSchema.parse(2025)).toBe(2025);
    expect(yearSchema.parse('2026')).toBe(2026);
  });

  it.each([1899, 2025.5, new Date().getFullYear() + 6, 'soon'])('rejects %j', (year) => {
    expect(yearSchema.safeParse(year).success).toBe(false);
  });
});

describe('tags', () => {
  it('parseTags trims, lowercases, drops empties and dedupes', () => {
    expect(parseTags('spooky, Ghost ,  kiro, ,GHOST,spooky')).toEqual(['spooky', 'ghost', 'kiro']);
    expect(parseTags('')).toEqual([]);
  });

  it('rejects too many or too long tags', () => {
    expect(tagsSchema.safeParse(Array.from({ length: 13 }, (_, i) => `t${i}`)).success).toBe(false);
    expect(tagsSchema.safeParse(['x'.repeat(33)]).success).toBe(false);
    expect(tagsSchema.safeParse(['  ']).success).toBe(false);
  });

  it('property: parseTags output is lowercase, trimmed and unique', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^[ A-Za-z]{0,10}$/), { maxLength: 12 }), (parts) => {
        const tags = parseTags(parts.join(','));
        expect(new Set(tags).size).toBe(tags.length);
        for (const t of tags) {
          expect(t).toBe(t.trim().toLowerCase());
          expect(t.length).toBeGreaterThan(0);
        }
      }),
    );
  });
});

describe('series/artwork schemas', () => {
  it('fills defaults', () => {
    const s = seriesSchema.parse({ id: 's', slug: 'one', title: 'One', year: 2025 });
    expect(s).toMatchObject({ overline: '', description: '', sortOrder: 0 });
    const a = artworkSchema.parse(validArtwork);
    expect(a).toMatchObject({ tags: [], blinkUrl: null, isSecret: false, sortOrder: 0, description: '' });
  });

  it('rejects bad slugs, years and tags in artworks', () => {
    expect(artworkSchema.safeParse({ ...validArtwork, slug: 'Bad Slug' }).success).toBe(false);
    expect(artworkSchema.safeParse({ ...validArtwork, year: 1800 }).success).toBe(false);
    expect(artworkSchema.safeParse({ ...validArtwork, tags: ['ok', ''] }).success).toBe(false);
    expect(artworkSchema.safeParse({ ...validArtwork, width: 0 }).success).toBe(false);
  });
});
