/**
 * One-shot confirmation after an admin save/delete, carried in the redirect URL
 * (`?saved=<slug>` or `?deleted=series|artwork`). Pure, so the actions and the list pages share it.
 * The values come from the URL, so they are re-validated before rendering.
 */

export type DeletedKind = 'series' | 'artwork';
export type Flash = { type: 'saved'; slug: string } | { type: 'deleted'; kind: DeletedKind };

/** Same alphabet and length cap as `slugSchema`. */
const MAX_SLUG = 80;
const SLUG_CHARS = /^[a-z0-9-]+$/;
const DELETED_KINDS: readonly DeletedKind[] = ['series', 'artwork'];

type Param = string | string[] | undefined;

function first(value: Param): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function safeSlug(value: string | undefined): string | null {
  if (!value || value.length > MAX_SLUG || !SLUG_CHARS.test(value)) return null;
  return value;
}

/** Builds `/admin/...?<params>` with the flash param last; empty params are skipped. */
export function adminUrlWithFlash(path: string, flash: Flash, params: Record<string, string | null | undefined> = {}): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  if (flash.type === 'saved') {
    const slug = safeSlug(flash.slug);
    if (slug) search.set('saved', slug);
  } else {
    search.set('deleted', flash.kind);
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

/** Reads the flash from page `searchParams`; anything malformed is ignored. */
export function parseFlash(searchParams: { saved?: Param; deleted?: Param }): Flash | null {
  const slug = safeSlug(first(searchParams.saved));
  if (slug) return { type: 'saved', slug };
  const kind = first(searchParams.deleted);
  if (kind && (DELETED_KINDS as readonly string[]).includes(kind)) return { type: 'deleted', kind: kind as DeletedKind };
  return null;
}

/** Caption text, e.g. `SAVED — NIGHT-OF-SPECS` or `SERIES DELETED`. */
export function flashText(flash: Flash): string {
  return flash.type === 'saved' ? `SAVED — ${flash.slug.toUpperCase()}` : `${flash.kind.toUpperCase()} DELETED`;
}
