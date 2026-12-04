import fc from 'fast-check';
import { adminUrlWithFlash, flashText, parseFlash } from './flash';

const SERIES_ID = '6f1c2a34-5b6d-4e7f-8a9b-0c1d2e3f4a5b';

describe('adminUrlWithFlash', () => {
  it('adds ?saved=<slug>', () => {
    expect(adminUrlWithFlash('/admin/series', { type: 'saved', slug: 'night-of-specs' })).toBe('/admin/series?saved=night-of-specs');
  });

  it('keeps the series filter for artworks', () => {
    expect(adminUrlWithFlash('/admin/artworks', { type: 'saved', slug: 'the-watcher' }, { series: SERIES_ID })).toBe(
      `/admin/artworks?series=${SERIES_ID}&saved=the-watcher`,
    );
    expect(adminUrlWithFlash('/admin/artworks', { type: 'deleted', kind: 'artwork' }, { series: SERIES_ID })).toBe(
      `/admin/artworks?series=${SERIES_ID}&deleted=artwork`,
    );
  });

  it('drops an unsafe slug and empty params', () => {
    expect(adminUrlWithFlash('/admin/series', { type: 'saved', slug: '<script>' }, { series: null })).toBe('/admin/series');
  });
});

describe('parseFlash', () => {
  it('reads saved and deleted params', () => {
    expect(parseFlash({ saved: 'night-of-specs' })).toEqual({ type: 'saved', slug: 'night-of-specs' });
    expect(parseFlash({ deleted: 'series' })).toEqual({ type: 'deleted', kind: 'series' });
    expect(parseFlash({ deleted: ['artwork', 'series'] })).toEqual({ type: 'deleted', kind: 'artwork' });
  });

  it('ignores missing, unknown, too long or non-slug values', () => {
    expect(parseFlash({})).toBeNull();
    expect(parseFlash({ deleted: 'everything' })).toBeNull();
    expect(parseFlash({ saved: 'a'.repeat(81) })).toBeNull();
    expect(parseFlash({ saved: 'Hello World' })).toBeNull();
    expect(parseFlash({ saved: '<img src=x>' })).toBeNull();
  });

  it('only ever returns slug characters, at most 80 of them', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), (raw) => {
        const flash = parseFlash({ saved: raw });
        if (flash?.type === 'saved') {
          expect(flash.slug).toMatch(/^[a-z0-9-]{1,80}$/);
          expect(flash.slug).toBe(raw);
        }
      }),
    );
  });

  it('round-trips through the URL builder', () => {
    const url = new URL(adminUrlWithFlash('/admin/series', { type: 'saved', slug: 'crew-of-spirits' }), 'http://x');
    expect(parseFlash({ saved: url.searchParams.get('saved') ?? undefined })).toEqual({ type: 'saved', slug: 'crew-of-spirits' });
  });
});

describe('flashText', () => {
  it('renders mono caption text', () => {
    expect(flashText({ type: 'saved', slug: 'night-of-specs' })).toBe('SAVED — NIGHT-OF-SPECS');
    expect(flashText({ type: 'deleted', kind: 'series' })).toBe('SERIES DELETED');
    expect(flashText({ type: 'deleted', kind: 'artwork' })).toBe('ARTWORK DELETED');
  });
});
