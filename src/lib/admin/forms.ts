/**
 * Pure FormData -> validated input parsing for the admin server actions.
 * No Next.js imports, so it can be unit tested directly.
 */
import { z } from 'zod';
import { artworkInputSchema, seriesInputSchema, type ArtworkInput, type SeriesInput } from '@/lib/data/schemas';
import { isAllowedImageUrl } from './storage';

export type FieldErrors = Partial<Record<string, string[]>>;

/** Result returned by every admin action (redirects on success, so `ok: true` is rarely seen by the UI). */
export type ActionResult = { ok: true; message?: string } | { ok: false; message: string; fieldErrors?: FieldErrors };
/** `useActionState` state: null before the first submit. */
export type ActionState = ActionResult | null;

export const MAX_YEAR = new Date().getFullYear() + 5;
export const MIN_YEAR = 1900;
export const FORM_ERROR_MESSAGE = 'Some fields need attention.';
export const SLUG_TAKEN_MESSAGE = 'Slug already in use';

const idSchema = z.guid('Invalid id');
type ZodIssue = z.ZodError['issues'][number];

type Parsed<T> = { ok: true; id: string | null; data: T } | { ok: false; result: Extract<ActionResult, { ok: false }> };

/** Reads a text field; missing fields and File entries become ''. */
export function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === 'string' ? v : '';
}

function checkbox(formData: FormData, name: string): boolean {
  const v = text(formData, name);
  return v === 'on' || v === 'true' || v === '1';
}

/** Splits the comma input into raw tags; `tagsSchema` (inside the input schema) trims, lowercases and dedupes. */
export function splitTags(input: string): string[] {
  return input
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

function friendlyMessage(field: string, issue: ZodIssue): string {
  switch (field) {
    case 'title':
      return issue.code === 'too_big' ? 'Keep the title under 120 characters' : 'Title is required';
    case 'author':
      return issue.code === 'too_big' ? 'Keep the name under 120 characters' : 'Author is required';
    case 'slug':
      if (issue.code === 'too_big') return 'Keep the slug under 80 characters';
      return issue.message;
    case 'year':
      return `Enter a year between ${MIN_YEAR} and ${MAX_YEAR}`;
    case 'sortOrder':
      return 'Use a whole number, 0 or more';
    case 'seriesId':
      return 'Choose a series';
    case 'overline':
      return 'Keep the overline under 80 characters';
    case 'description':
      return 'The description is too long';
    case 'tags':
      if (issue.path.length > 1) return 'Each tag can be at most 32 characters';
      return 'Use at most 12 tags';
    default:
      return issue.message;
  }
}

export function toFieldErrors(error: z.ZodError): FieldErrors {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? 'form');
    // One message per field: the first issue is the most useful ("Slug is required", not also "use lowercase").
    if (out[field]) continue;
    out[field] = [friendlyMessage(field, issue)];
  }
  return out;
}

function fail(fieldErrors: FieldErrors, message = FORM_ERROR_MESSAGE): { ok: false; result: Extract<ActionResult, { ok: false }> } {
  return { ok: false, result: { ok: false, message, fieldErrors } };
}

function parseId(formData: FormData): { ok: true; id: string | null } | { ok: false } {
  const raw = text(formData, 'id').trim();
  if (!raw) return { ok: true, id: null };
  return idSchema.safeParse(raw).success ? { ok: true, id: raw } : { ok: false };
}

export function parseSeriesForm(formData: FormData): Parsed<SeriesInput> {
  const id = parseId(formData);
  if (!id.ok) return fail({}, 'This series no longer exists.');
  const parsed = seriesInputSchema.safeParse({
    title: text(formData, 'title'),
    slug: text(formData, 'slug'),
    overline: text(formData, 'overline'),
    year: text(formData, 'year').trim(),
    description: text(formData, 'description'),
    sortOrder: text(formData, 'sortOrder').trim() || '0',
  });
  if (!parsed.success) return fail(toFieldErrors(parsed.error));
  return { ok: true, id: id.id, data: parsed.data };
}

export interface ArtworkImages {
  imageUrl: string;
  thumbUrl: string;
  blinkUrl: string | null;
  width: number;
  height: number;
}

export type ArtworkFormData = Omit<ArtworkInput, 'width' | 'height'> & ArtworkImages;

const positiveInt = z.coerce.number().int().positive();

/**
 * Parses the artwork form. Image URLs come from the browser upload step, so they must point at our storage bucket
 * (`storagePrefix`), at the bundled `/seed/` images, or be one of `trustedUrls` (the URLs already stored on the row being edited).
 */
export function parseArtworkForm(formData: FormData, storagePrefix: string | null, trustedUrls: readonly string[] = []): Parsed<ArtworkFormData> {
  const allowed = (url: string) => trustedUrls.includes(url) || isAllowedImageUrl(url, storagePrefix);
  const id = parseId(formData);
  if (!id.ok) return fail({}, 'This artwork no longer exists.');

  const seriesId = text(formData, 'seriesId').trim();
  const parsed = artworkInputSchema.safeParse({
    seriesId,
    title: text(formData, 'title'),
    slug: text(formData, 'slug'),
    description: text(formData, 'description'),
    author: text(formData, 'author'),
    year: text(formData, 'year').trim(),
    tags: splitTags(text(formData, 'tags')),
    sortOrder: text(formData, 'sortOrder').trim() || '0',
    isSecret: checkbox(formData, 'isSecret'),
  });

  const errors: Record<string, string[]> = parsed.success ? {} : (toFieldErrors(parsed.error) as Record<string, string[]>);
  if (seriesId && !idSchema.safeParse(seriesId).success) errors.seriesId = ['Choose a series'];

  const imageUrl = text(formData, 'imageUrl').trim();
  const thumbUrl = text(formData, 'thumbUrl').trim();
  const blinkRaw = text(formData, 'blinkUrl').trim();
  const width = positiveInt.safeParse(text(formData, 'width').trim());
  const height = positiveInt.safeParse(text(formData, 'height').trim());

  if (!imageUrl || !thumbUrl) {
    errors.image = ['Choose an image'];
  } else if (!allowed(imageUrl) || !allowed(thumbUrl)) {
    errors.image = ['Images must be uploaded to the gallery storage'];
  } else if (!width.success || !height.success) {
    errors.image = ['Image dimensions are missing. Pick the image again.'];
  }
  if (blinkRaw && !allowed(blinkRaw)) {
    errors.blink = ['Images must be uploaded to the gallery storage'];
  }

  if (!parsed.success || Object.keys(errors).length > 0 || !width.success || !height.success) return fail(errors);

  const { width: _w, height: _h, ...input } = parsed.data;
  return {
    ok: true,
    id: id.id,
    data: { ...input, imageUrl, thumbUrl, blinkUrl: blinkRaw || null, width: width.data, height: height.data },
  };
}

/** Postgres unique violation (duplicate slug). */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === '23505';
}

export function slugTakenResult(): Extract<ActionResult, { ok: false }> {
  return { ok: false, message: FORM_ERROR_MESSAGE, fieldErrors: { slug: [SLUG_TAKEN_MESSAGE] } };
}
