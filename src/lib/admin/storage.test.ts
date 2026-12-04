import fc from 'fast-check';
import { artworkObjectKeys, isAllowedImageUrl, objectKeysOf, storageKeyFromUrl, storagePublicPrefix } from './storage';
import { safeAdminNext, isPublicAdminPath, loginUrlFor } from './paths';

const PREFIX = storagePublicPrefix('https://demo.supabase.co/');

describe('storage helpers', () => {
  it('builds the public prefix', () => {
    expect(PREFIX).toBe('https://demo.supabase.co/storage/v1/object/public/artworks/');
  });

  it('builds keys under the series folder', () => {
    expect(artworkObjectKeys('night-of-specs', 'the-watcher', 1700000000000)).toEqual({
      detail: 'night-of-specs/the-watcher-1700000000000.webp',
      thumb: 'night-of-specs/the-watcher-1700000000000-thumb.webp',
      blink: 'night-of-specs/the-watcher-1700000000000-blink.webp',
    });
  });

  it('keeps keys safe for any input', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.nat(), (series, slug, ts) => {
        const keys = artworkObjectKeys(series, slug, ts);
        for (const key of Object.values(keys)) expect(key).toMatch(/^[a-z0-9-]+\/[a-z0-9-]+\.webp$/);
      }),
    );
  });

  it('extracts keys only from our bucket', () => {
    expect(storageKeyFromUrl(`${PREFIX}a/b.webp`, PREFIX)).toBe('a/b.webp');
    expect(storageKeyFromUrl(`${PREFIX}a/b%20c.webp?v=1`, PREFIX)).toBe('a/b c.webp');
    expect(storageKeyFromUrl('/seed/x.webp', PREFIX)).toBeNull();
    expect(storageKeyFromUrl(`${PREFIX}../x.webp`, PREFIX)).toBeNull();
    expect(storageKeyFromUrl(`${PREFIX}a//x.webp`, PREFIX)).toBeNull();
    expect(storageKeyFromUrl(`${PREFIX}a/b.webp`, null)).toBeNull();
  });

  it('allows bucket and seed URLs only', () => {
    expect(isAllowedImageUrl(`${PREFIX}a/b.webp`, PREFIX)).toBe(true);
    expect(isAllowedImageUrl('/seed/the-last-spirit-thumb.webp', PREFIX)).toBe(true);
    expect(isAllowedImageUrl('/seed/../../etc/passwd.webp', PREFIX)).toBe(false);
    expect(isAllowedImageUrl('https://evil.example/a.webp', PREFIX)).toBe(false);
    expect(isAllowedImageUrl('javascript:alert(1)', PREFIX)).toBe(false);
  });

  it('dedupes object keys and skips foreign urls', () => {
    expect(objectKeysOf([`${PREFIX}a.webp`, `${PREFIX}a.webp`, null, '/seed/x.webp'], PREFIX)).toEqual(['a.webp']);
  });
});

describe('admin paths', () => {
  it('only allows admin paths for ?next=', () => {
    expect(safeAdminNext('/admin/artworks?series=1')).toBe('/admin/artworks?series=1');
    expect(safeAdminNext('/admin')).toBe('/admin');
    expect(safeAdminNext(null)).toBe('/admin/series');
    expect(safeAdminNext('https://evil.example')).toBe('/admin/series');
    expect(safeAdminNext('//evil.example/admin')).toBe('/admin/series');
    expect(safeAdminNext('/administrator')).toBe('/admin/series');
    expect(safeAdminNext('/admin/login')).toBe('/admin/series');
    expect(safeAdminNext('/admin\\@evil')).toBe('/admin/series');
  });

  it('knows the public admin paths', () => {
    expect(isPublicAdminPath('/admin/login')).toBe(true);
    expect(isPublicAdminPath('/admin')).toBe(false);
    expect(isPublicAdminPath('/admin/loginx')).toBe(false);
  });

  it('builds login urls with next', () => {
    expect(loginUrlFor('/admin/series/new')).toBe('/admin/login?next=%2Fadmin%2Fseries%2Fnew');
    expect(loginUrlFor('/admin/artworks', '?series=x')).toBe('/admin/login?next=%2Fadmin%2Fartworks%3Fseries%3Dx');
  });
});
