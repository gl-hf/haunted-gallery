'use server';
/**
 * Admin server actions. Every action re-checks the admin session (the proxy is only an optimisation),
 * validates with the zod schemas, writes through the cookie-bound Supabase client (RLS applies) and
 * revalidates the public routes so changes appear without a redeploy.
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { AdminAuthError, requireAdmin, type AdminRole, type AdminSupabase } from '@/lib/admin/auth';
import { DEMO_MESSAGES, demoSeedBlock, type DemoAction } from '@/lib/admin/demo';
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

async function authorize(): Promise<{ ok: true; supabase: AdminSupabase; role: AdminRole } | { ok: false; result: Failure }> {
  try {
    const { supabase, role } = await requireAdmin();
    return { ok: true, supabase, role };
  } catch (e) {
    if (e instanceof AdminAuthError) return { ok: false, result: { ok: false, message: e.message } };
    throw e; // redirect() to the login page, or an unexpected error
  }
}

function dbFailure(context: string, error: { code?: string; message?: string }): Failure {
  // Codes and messages only: never log tokens or request bodies.
  console.error(`[admin] ${context} failed:`, error.code ?? 'unknown', error.message ?? '');
  return { ok: false, message: GENERIC_ERROR };
}

/** For the demo account: a message when the target row belongs to the protected seed exhibition (RLS enforces it too). */
async function demoBlock(
  supabase: AdminSupabase,
  role: AdminRole,
  table: 'series' | 'artworks',
  id: string,
  action: DemoAction,
): Promise<Failure | null> {
  if (role !== 'demo') return null;
  const { data, error } = await supabase.from(table).select('is_seed').eq('id', id).maybeSingle();
  if (error) return dbFailure(`check ${table} seed flag`, error);
  const message = demoSeedBlock(role, data as { is_seed: boolean } | null, action);
  return message ? { ok: false, message } : null;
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
    const blocked = await demoBlock(supabase, auth.role, 'series', parsed.id, 'edit');
    if (blocked) return blocked;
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
  redirect('/admin/series');
}

export async function deleteSeries(id: string): Promise<ActionResult> {
  const auth = await authorize();
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'This series no longer exists.' };
  const { supabase } = auth;
  const blocked = await demoBlock(supabase, auth.role, 'series', id, 'delete');
  if (blocked) return blocked;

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
  redirect('/admin/series');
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
    const blocked = await demoBlock(supabase, auth.role, 'artworks', rawId, 'edit');
    if (blocked) return blocked;
    const before = await supabase.from('artworks').select('slug, image_url, thumb_url, blink_url').eq('id', rawId).maybeSingle();
    if (before.error) return dbFailure('load artwork', before.error);
    if (!before.data) return { ok: false, message: 'This artwork no longer exists.' };
    previous = before.data as PreviousRow;
  }

  const trusted = previous ? [previous.image_url, previous.thumb_url, previous.blink_url].filter((u): u is string => Boolean(u)) : [];
  const parsed = parseArtworkForm(formData, prefix, trusted);
  if (!parsed.ok) return parsed.result;
  const row = artworkToRow(parsed.data);

  if (auth.role === 'demo' && row.is_secret) {
    return { ok: false, message: FORM_ERROR_MESSAGE, fieldErrors: { isSecret: [DEMO_MESSAGES.secret] } };
  }
  const series = await supabase.from('series').select('slug').eq('id', row.series_id).maybeSingle();
  if (series.error) return dbFailure('load series', series.error);
  if (!series.data) return { ok: false, message: FORM_ERROR_MESSAGE, fieldErrors: { seriesId: ['Choose a series'] } };
  const seriesSlug = (series.data as { slug: string }).slug;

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
  redirect(`/admin/artworks?series=${encodeURIComponent(row.series_id)}`);
}

export async function deleteArtwork(id: string): Promise<ActionResult> {
  const auth = await authorize();
  if (!auth.ok) return auth.result;
  if (!idSchema.safeParse(id).success) return { ok: false, message: 'This artwork no longer exists.' };
  const { supabase } = auth;
  const blocked = await demoBlock(supabase, auth.role, 'artworks', id, 'delete');
  if (blocked) return blocked;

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
  redirect(rows[0] ? `/admin/artworks?series=${encodeURIComponent(rows[0].series_id)}` : '/admin/artworks');
}

// ---------- session ----------

export async function signOut(): Promise<void> {
  if (supabaseEnv()) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.signOut();
    if (error) console.warn('[admin] sign out failed:', error.message);
  }
  revalidatePath('/admin', 'layout');
  redirect(ADMIN_LOGIN);
}
