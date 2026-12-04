/**
 * The seven Kiro ghosts (requirement 4.1, `.kiro/specs/haunted-mode`). Do not add or remove ghosts without
 * updating the spec and the tests.
 */
import type { GhostLocation } from '../contracts';

export const GHOSTS_BY_LOCATION = {
  hall: ['hall-1', 'hall-2'],
  clothesline: ['line-1', 'line-2', 'line-3'],
  page: ['page-1', 'page-2'],
} as const satisfies Record<GhostLocation, readonly string[]>;

export type GhostId = (typeof GHOSTS_BY_LOCATION)[GhostLocation][number];

export const GHOST_IDS: readonly GhostId[] = [
  ...GHOSTS_BY_LOCATION.hall,
  ...GHOSTS_BY_LOCATION.clothesline,
  ...GHOSTS_BY_LOCATION.page,
];

export const GHOST_COUNT = 7;

export function isGhostId(id: unknown): id is GhostId {
  return typeof id === 'string' && (GHOST_IDS as readonly string[]).includes(id);
}

export function ghostLocation(id: GhostId): GhostLocation {
  if (id.startsWith('hall-')) return 'hall';
  if (id.startsWith('line-')) return 'clothesline';
  return 'page';
}

/**
 * Ghosts a host shows on one visit (requirement 4.7): both uncaught hall ghosts on `/` (one peeks at a time),
 * otherwise the lowest-numbered uncaught ghost of the location.
 */
export function hostedGhosts(location: GhostLocation, caught: readonly string[]): GhostId[] {
  const free = (GHOSTS_BY_LOCATION[location] as readonly GhostId[]).filter((id) => !caught.includes(id));
  return location === 'hall' ? free : free.slice(0, 1);
}

/** Public routes and their ghost location; null where no ghosts live (`/secret`, `/admin`, unknown). */
export function locationForPath(pathname: string | null | undefined): GhostLocation | null {
  if (!pathname) return null;
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (p === '/') return 'hall';
  if (p.startsWith('/series/')) return 'clothesline';
  if (p === '/gallery' || p === '/artists' || p === '/info' || p.startsWith('/artwork/')) return 'page';
  return null;
}
