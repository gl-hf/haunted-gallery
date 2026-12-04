import fc from 'fast-check';
import { GHOST_COUNT, GHOST_IDS, ghostLocation, hostedGhosts, isGhostId, locationForPath } from './registry';

describe('ghost registry', () => {
  it('has exactly 7 unique ghosts', () => {
    expect(GHOST_COUNT).toBe(7);
    expect(new Set(GHOST_IDS).size).toBe(GHOST_COUNT);
    expect(GHOST_IDS).toEqual(['hall-1', 'hall-2', 'line-1', 'line-2', 'line-3', 'page-1', 'page-2']);
  });

  it('maps ids to locations', () => {
    expect(ghostLocation('hall-2')).toBe('hall');
    expect(ghostLocation('line-3')).toBe('clothesline');
    expect(ghostLocation('page-1')).toBe('page');
    expect(isGhostId('page-9')).toBe(false);
  });

  it('hosts both hall ghosts and the lowest uncaught ghost elsewhere', () => {
    expect(hostedGhosts('hall', [])).toEqual(['hall-1', 'hall-2']);
    expect(hostedGhosts('hall', ['hall-1'])).toEqual(['hall-2']);
    expect(hostedGhosts('clothesline', ['line-1'])).toEqual(['line-2']);
    expect(hostedGhosts('page', ['page-1', 'page-2'])).toEqual([]);
  });

  it('property: hosted ghosts are never caught and belong to the location', () => {
    fc.assert(
      fc.property(fc.subarray([...GHOST_IDS]), fc.constantFrom('hall', 'clothesline', 'page' as const), (caught, loc) => {
        const hosted = hostedGhosts(loc, caught);
        return hosted.every((id) => !caught.includes(id) && ghostLocation(id) === loc) && (loc === 'hall' || hosted.length <= 1);
      }),
    );
  });

  it('maps routes to locations', () => {
    expect(locationForPath('/')).toBe('hall');
    expect(locationForPath('/series/kiro-2025-first-haunting')).toBe('clothesline');
    expect(locationForPath('/gallery')).toBe('page');
    expect(locationForPath('/gallery/')).toBe('page');
    expect(locationForPath('/artwork/x')).toBe('page');
    expect(locationForPath('/artists')).toBe('page');
    expect(locationForPath('/info')).toBe('page');
    expect(locationForPath('/secret')).toBeNull();
    expect(locationForPath('/admin/series')).toBeNull();
    expect(locationForPath(null)).toBeNull();
  });
});
