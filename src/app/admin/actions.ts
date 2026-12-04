'use server';
/**
 * Admin server actions. Every action re-checks the admin session (the proxy is only an optimisation),
 * validates with the zod schemas, writes through the cookie-bound Supabase client (RLS applies) and
 * revalidates the public routes so changes appear without a redeploy.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { actionAuthResult, getAdminContext, type AdminSupabase } from '@/lib/admin/auth';
import { adminUrlWithFlash } from '@/lib/admin/flash';
import {
  FORM_ERROR_MESSAGE,
  isUniqueViolation,
  text,
  parseArtworkForm,
  parseSeriesForm,
  slugTakenResult,
  type ActionResult,
  type ActionState,
} from '@/lib/admin/forms';
import { ADMIN_LOGIN } from '@/lib/admin/paths';
import { artworkToRow, seriesToRow } from '@/lib/admin/rows';
import { objectKeysOf, storagePublicPrefix } from '@/lib/admin/storage';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { STORAGE_BUCKET, supabaseEnv } from '@/lib/supabase/env';
import { z } from 'zod';

type Failure = Extract<ActionResult, { ok: false }>;

const GENERIC_ERROR = 'Something went wrong while saving. Please try again.';
const idSchema = z.guid();

/**
 * Never redirects: if the session expired mid-edit the action returns a message and the form keeps its input
 * (the proxy also lets server-action POSTs through without a session for this reason).
 */
async function authorize(): Promise<{ ok: true; supabase: AdminSupabase } | { ok: false; result: Failure }> {
  const auth = actionAuthResult(await getAdminContext());
  return auth.ok ? auth : { ok: false, result: { ok: false, message: auth.message } };
}

function dbFailure(context: string, error: { code?: string; message?: string }): Failure {
  // Codes and messages only: never log tokens or request bodies.
  console.error(`[admin] ${context} failed:`, error.code ?? 'unknown', error.message ?? '');
  return { ok: false, message: GENERIC_ERROR };
}

function storagePrefix(): string | null {
  const env = supabaseEnv();
  return env ? storagePublicPrefix(env.url) : null;
}

/** Refreshes every public page that can show series or artworks, plus the admin lists. */
function revalidateGallery(slugs: { series?: (string | null | undefined)[]; artworks?: (string | null | undefined)[] } = {}) {
  for (const path of ['/', '/gallery', '/artists', '/secret', '/api/search-index']) revalidatePath(path);
  // Route patterns include the (site) group because page tags derive from the route file path.
  revalidatePath('/(site)/series/[slug]', 'page');
  revalidatePath('/(site)/artwork/[slug]', 'page');
  for (const slug of new Set(slugs.series ?? [])) if (slug) revalidatePath(`/series/${slug}`);
  for (const slug of new Set(slugs.artworks ?? [])) if (slug) revalidatePath(`/artwork/${slug}`);
  revalidatePath('/admin', 'layout');
}

async function removeStorageObjects(supabase: AdminSupabase, keys: string[]) {
  if (keys.length === 0) return;
  const { error } = await supabase.storage.from(STORAGE_BUCKET).remove(keys);
  if (error) console.warn('[admin] storage cleanup failed:', error.message);
}

// ---------- series ----------

export async function saveSeries(_prev: ActionState, formData: FormData): Promise<ActionResult> {
  const auth = await authorize();
  if (!auth.ok) return auth.result;
  const parsed = parseSeriesForm(formData);
  if (!parsed.ok) return parsed.result;

  const { supabase } = auth;
  const row = seriesToRow(parsed.data);
  let previousSlug: string | null = null;

  if (parsed.id) {
    const before = await supabase.from('series').select('slug').eq('id', parsed.id).maybeSingle();
    if (before.error) return dbFailure('load series', before.error);
    if (!before.data) return { ok: false, message: 'This series no longer exists.' };
    previousSlug = (before.data as { slug: string }).slug;
    const { error } = await supabase.from('series').update(row).eq('id', parsed.id);
    if (error) return isUniqueViolation(error) ? slugTakenResult() : dbFailure('update series', error);
  } else {
    const { error } = await supabase.from('series').insert(row);
    if (error) return isUniqueViolation(error) ? slugTakenResult() : dbFailure('create series', error);
  }

  revalidateGallery({ series: [previousSlug, row.slug] });
  redirect(adminUrlWithFlash('/admin/series', { type: 'saved', slug: row.slug }));
}

export async function deleteSeries(id: string): Promise<ActionResult> {
  const auth = await authorize();
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'This series no longer exists.' };
  const { supabase } = auth;

  const works = await supabase.from('artworks').select('slug, image_url, thumb_url, blink_url').eq('series_id', id);
  if (works.error) return dbFailure('load series works', works.error);
  const rows = (works.data ?? []) as { slug: string; image_url: string; thumb_url: string; blink_url: string | null }[];

  const deleted = await supabase.from('series').delete().eq('id', id).select('slug');
  if (deleted.error) return dbFailure('delete series', deleted.error);
  const seriesSlugs = ((deleted.data ?? []) as { slug: string }[]).map((r) => r.slug);
  if (seriesSlugs.length === 0) return { ok: false, message: 'This series no longer exists.' };

  // Artworks go with the series (on delete cascade); their files are cleaned up best effort.
  await removeStorageObjects(
    supabase,
    objectKeysOf(
      rows.flatMap((r) => [r.image_url, r.thumb_url, r.blink_url]),
      storagePrefix(),
    ),
  );

  revalidateGallery({ series: seriesSlugs, artworks: rows.map((r) => r.slug) });
  redirect(adminUrlWithFlash('/admin/series', { type: 'deleted', kind: 'series' }));
}

// ---------- artworks ----------

export async function saveArtwork(_prev: ActionState, formData: FormData): Promise<ActionResult> {
  const auth = await authorize();
  if (!auth.ok) return auth.result;
  const { supabase } = auth;
  const prefix = storagePrefix();

  // When editing, load the current row first: its image URLs stay valid even if they predate the bucket rules.
  type PreviousRow = { slug: string; image_url: string; thumb_url: string; blink_url: string | null };
  let previous: PreviousRow | null = null;
  const rawId = text(formData, 'id').trim();
  if (rawId && idSchema.safeParse(rawId).success) {
    const before = await supabase.from('artworks').select('slug, image_url, thumb_url, blink_url').eq('id', rawId).maybeSingle();
    if (before.error) return dbFailure('load artwork', before.error);
    if (!before.data) return { ok: false, message: 'This artwork no longer exists.' };
    previous = before.data as PreviousRow;
  }

  const trusted = previous ? [previous.image_url, previous.thumb_url, previous.blink_url].filter((u): u is string => Boolean(u)) : [];
  const parsed = parseArtworkForm(formData, prefix, trusted);
  if (!parsed.ok) return parsed.result;
  const row = artworkToRow(parsed.data);

  const series = await supabase.from('series').select('slug').eq('id', row.series_id).maybeSingle();
  if (series.error) return dbFailure('load series', series.error);
  if (!series.data) return { ok: false, message: FORM_ERROR_MESSAGE, fieldErrors: { seriesId: ['Choose a series'] } };
  const seriesSlug = (series.data as { slug: string }).slug;

  if (row.is_secret) {
    // The site shows exactly one secret work (`getSecretArtwork` takes the first), so allow only one.
    let others = supabase.from('artworks').select('title').eq('is_secret', true);
    if (parsed.id) others = others.neq('id', parsed.id);
    const secret = await others.limit(1);
    if (secret.error) return dbFailure('check secret work', secret.error);
    const taken = ((secret.data ?? []) as { title: string }[])[0];
    if (taken) {
      return {
        ok: false,
        message: FORM_ERROR_MESSAGE,
        fieldErrors: { isSecret: [`Another work is already the secret work: ${taken.title}. Unmark it first.`] },
      };
    }
  }

  if (parsed.id && previous) {
    const { error } = await supabase.from('artworks').update(row).eq('id', parsed.id);
    if (error) return isUniqueViolation(error) ? slugTakenResult() : dbFailure('update artwork', error);
  } else {
    const { error } = await supabase.from('artworks').insert(row);
    if (error) return isUniqueViolation(error) ? slugTakenResult() : dbFailure('create artwork', error);
  }

  if (previous) {
    // Replaced images: delete the old objects only after the row points at the new ones.
    const current = new Set([row.image_url, row.thumb_url, row.blink_url]);
    const stale = [previous.image_url, previous.thumb_url, previous.blink_url].filter((u) => u && !current.has(u));
    await removeStorageObjects(supabase, objectKeysOf(stale, prefix));
  }

  revalidateGallery({ series: [seriesSlug], artworks: [previous?.slug, row.slug] });
  redirect(adminUrlWithFlash('/admin/artworks', { type: 'saved', slug: row.slug }, { series: row.series_id }));
}

export async function deleteArtwork(id: string): Promise<ActionResult> {
  const auth = await authorize();
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'This artwork no longer exists.' };
  const { supabase } = auth;

  const deleted = await supabase.from('artworks').delete().eq('id', id).select('slug, series_id, image_url, thumb_url, blink_url');
  if (deleted.error) return dbFailure('delete artwork', deleted.error);
  const rows = (deleted.data ?? []) as { slug: string; series_id: string; image_url: string; thumb_url: string; blink_url: string | null }[];
  if (rows.length === 0) return { ok: false, message: 'This artwork no longer exists.' };

  await removeStorageObjects(
    supabase,
    objectKeysOf(
      rows.flatMap((r) => [r.image_url, r.thumb_url, r.blink_url]),
      storagePrefix(),
    ),
  );

  revalidateGallery({ artworks: rows.map((r) => r.slug) });
  redirect(adminUrlWithFlash('/admin/artworks', { type: 'deleted', kind: 'artwork' }, { series: rows[0]?.series_id }));
}

// ---------- session ----------

export async function signOut(): Promise<void> {
  if (supabaseEnv()) {
    const supabase = await createSupabaseServerClient();
    // Local scope clears this browser's cookies first and revokes best effort, so a network error cannot leave
    // the session in place (the default global scope keeps it and the login page would bounce straight back).
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) console.warn('[admin] sign out failed:', error.message);
  }
  revalidatePath('/admin', 'layout');
  redirect(ADMIN_LOGIN);
}
