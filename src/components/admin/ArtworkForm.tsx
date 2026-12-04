'use client';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { startTransition, useActionState, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { Artwork } from '@/lib/data/types';
import { slugify, slugSchema } from '@/lib/data/schemas';
import { saveArtwork } from '@/app/admin/actions';
import { FORM_ERROR_MESSAGE, MAX_YEAR, MIN_YEAR, type ActionResult, type ActionState, type FieldErrors } from '@/lib/admin/forms';
import {
  THUMB_EDGE,
  checkEncodedBudget,
  fitWithin,
  formatBytes,
  prepareBlinkImage,
  prepareMainImage,
  validateImageFile,
  type EncodedImage,
  type PreparedImages,
  type Size,
} from '@/lib/admin/image';
import { removeObjects, uploadArtworkImages } from '@/lib/admin/upload';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { Field } from './Field';
import { FormFooter } from './FormFooter';
import { ImagePicker } from './ImagePicker';
import { TagInput } from './TagInput';
import s from './admin.module.css';

export interface SeriesOption {
  id: string;
  slug: string;
  title: string;
}

/** Object URL for a preview blob; the previous URL is revoked on change and on unmount. */
function usePreviewUrl(): [string | null, (blob: Blob | null) => void] {
  const [url, setUrl] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current);
      current.current = null;
    },
    [],
  );
  const set = useCallback((blob: Blob | null) => {
    if (current.current) URL.revokeObjectURL(current.current);
    current.current = blob ? URL.createObjectURL(blob) : null;
    setUrl(current.current);
  }, []);
  return [url, set];
}

function errorMessage(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback;
}

/**
 * Create / edit an artwork. Images are decoded and re-encoded to WebP in the browser, uploaded straight to
 * Supabase Storage on submit, and only their URLs + detail dimensions are sent to `saveArtwork`.
 * Uploaded files are removed again if the save fails.
 */
export function ArtworkForm({
  artwork,
  series,
  authors,
  defaultSeriesId,
}: {
  artwork?: Artwork;
  series: SeriesOption[];
  authors: string[];
  defaultSeriesId?: string | null;
}) {
  const [title, setTitle] = useState(artwork?.title ?? '');
  const [slug, setSlug] = useState(artwork?.slug ?? '');
  const [slugEdited, setSlugEdited] = useState(Boolean(artwork));

  const [main, setMain] = useState<PreparedImages | null>(null);
  const [blinkFile, setBlinkFile] = useState<File | null>(null);
  const [blink, setBlink] = useState<EncodedImage | null>(null);
  const [blinkCleared, setBlinkCleared] = useState(false);
  const [encoding, setEncoding] = useState<'main' | 'blink' | null>(null);
  const [imageErrors, setImageErrors] = useState<{ image?: string[]; blink?: string[] }>({});
  const [status, setStatus] = useState<string | null>(null);

  const [mainPreview, setMainPreview] = usePreviewUrl();
  const [blinkPreview, setBlinkPreview] = usePreviewUrl();

  /** Blink frames must match the thumbnail exactly so they can swap in place. */
  const thumbSize: Size | null = main
    ? { width: main.thumb.width, height: main.thumb.height }
    : artwork
      ? fitWithin(artwork.width, artwork.height, THUMB_EDGE)
      : null;

  async function encodeBlink(file: File, size: Size) {
    setEncoding('blink');
    try {
      const encoded = await prepareBlinkImage(file, size);
      setBlink(encoded);
      setBlinkPreview(encoded.blob);
      setBlinkCleared(false);
      setImageErrors((e) => ({ ...e, blink: undefined }));
    } catch (e) {
      setBlink(null);
      setBlinkPreview(null);
      setImageErrors((prev) => ({ ...prev, blink: [errorMessage(e, 'Could not process this image.')] }));
    } finally {
      setEncoding(null);
    }
  }

  async function pickMain(file: File) {
    const invalid = validateImageFile(file);
    if (invalid) {
      setImageErrors((e) => ({ ...e, image: [invalid] }));
      return;
    }
    setEncoding('main');
    try {
      const prepared = await prepareMainImage(file);
      setMain(prepared);
      setMainPreview(prepared.thumb.blob);
      const overBudget = checkEncodedBudget([prepared.detail.blob, prepared.thumb.blob]);
      setImageErrors((e) => ({ ...e, image: overBudget ? [overBudget] : undefined }));
      setEncoding(null);
      // A new aspect ratio means the blink frame has to be re-cut.
      if (blinkFile) await encodeBlink(blinkFile, { width: prepared.thumb.width, height: prepared.thumb.height });
    } catch (e) {
      setImageErrors((prev) => ({ ...prev, image: [errorMessage(e, 'Could not process this image.')] }));
      setEncoding(null);
    }
  }

  async function pickBlink(file: File) {
    const invalid = validateImageFile(file);
    if (invalid) {
      setImageErrors((e) => ({ ...e, blink: [invalid] }));
      return;
    }
    if (!thumbSize) {
      setImageErrors((e) => ({ ...e, blink: ['Choose the main image first.'] }));
      return;
    }
    setBlinkFile(file);
    await encodeBlink(file, thumbSize);
  }

  async function submit(prev: ActionState, formData: FormData): Promise<ActionResult> {
    const fieldErrors: FieldErrors = {};
    if (!main && !artwork) fieldErrors.image = ['Choose an image'];
    const budget = checkEncodedBudget([main?.detail.blob, main?.thumb.blob, blink?.blob]);
    if (budget) fieldErrors.image = [budget];
    if (Object.keys(fieldErrors).length > 0) {
      setStatus(null);
      return { ok: false, message: FORM_ERROR_MESSAGE, fieldErrors };
    }

    const client = main || blink ? createSupabaseBrowserClient() : null;
    let uploadedKeys: string[] = [];
    if (client) {
      const seriesSlug = series.find((o) => o.id === formData.get('seriesId'))?.slug ?? 'unsorted';
      const slugValue = String(formData.get('slug') ?? '');
      try {
        const uploaded = await uploadArtworkImages(client, {
          seriesSlug,
          artworkSlug: slugSchema.safeParse(slugValue).success ? slugValue : slugify(title),
          detail: main?.detail.blob,
          thumb: main?.thumb.blob,
          blink: blink?.blob,
        });
        uploadedKeys = uploaded.keys;
        if (main && uploaded.imageUrl && uploaded.thumbUrl) {
          formData.set('imageUrl', uploaded.imageUrl);
          formData.set('thumbUrl', uploaded.thumbUrl);
          formData.set('width', String(main.detail.width));
          formData.set('height', String(main.detail.height));
        }
        if (uploaded.blinkUrl) formData.set('blinkUrl', uploaded.blinkUrl);
      } catch (e) {
        setStatus(null);
        return { ok: false, message: errorMessage(e, 'Upload failed. Please try again.') };
      }
      setStatus('Saving…');
    }
    if (blinkCleared && !blink) formData.set('blinkUrl', '');

    try {
      const result = await saveArtwork(prev, formData);
      if (!result.ok && client) await removeObjects(client, uploadedKeys);
      setStatus(null);
      return result;
    } catch (e) {
      // A successful save redirects by throwing; let Next handle it.
      unstable_rethrow(e);
      if (client) await removeObjects(client, uploadedKeys);
      setStatus(null);
      return { ok: false, message: 'Could not save. Check your connection and try again.' };
    }
  }

  const [state, formAction, pending] = useActionState<ActionState, FormData>(submit, null);
  const serverErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const errors: FieldErrors = { ...serverErrors };
  if (imageErrors.image) errors.image = imageErrors.image;
  if (imageErrors.blink) errors.blink = imageErrors.blink;

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (encoding) return;
    const data = new FormData(e.currentTarget);
    setStatus(main || blink ? 'Uploading images…' : null);
    startTransition(() => formAction(data));
  }

  const mainMeta = main
    ? `${main.detail.width} × ${main.detail.height} px · ${formatBytes(main.detail.blob.size + main.thumb.blob.size)} webp`
    : artwork
      ? `${artwork.width} × ${artwork.height} px · current`
      : null;
  const shownBlink = blinkPreview ?? (blinkCleared ? null : (artwork?.blinkUrl ?? null));
  const busy = pending || encoding !== null;
  const initialSeries = artwork?.seriesId ?? (defaultSeriesId && series.some((o) => o.id === defaultSeriesId) ? defaultSeriesId : series[0]?.id);

  return (
    <form className={s.form} onSubmit={onSubmit} noValidate aria-busy={busy}>
      {artwork ? <input type="hidden" name="id" value={artwork.id} /> : null}
      <input type="hidden" name="imageUrl" defaultValue={artwork?.imageUrl ?? ''} />
      <input type="hidden" name="thumbUrl" defaultValue={artwork?.thumbUrl ?? ''} />
      <input type="hidden" name="blinkUrl" defaultValue={artwork?.blinkUrl ?? ''} />
      <input type="hidden" name="width" defaultValue={artwork?.width ?? ''} />
      <input type="hidden" name="height" defaultValue={artwork?.height ?? ''} />

      <div className={s.formGrid}>
        <ImagePicker
          id="field-image"
          label="Image"
          previewUrl={mainPreview ?? artwork?.thumbUrl ?? null}
          previewAlt={title ? `Preview of ${title}` : 'Preview'}
          meta={mainMeta}
          emptyText="No image"
          busy={encoding === 'main'}
          disabled={pending}
          errors={errors.image}
          hint="JPEG, PNG or WebP up to 15 MB. Saved as WebP: 2048 px detail + 512 px thumbnail."
          onPick={pickMain}
        />
        <ImagePicker
          id="field-blink"
          label="Blink image"
          previewUrl={shownBlink}
          previewAlt="Eyes-closed variant"
          meta={blink ? `${blink.width} × ${blink.height} px · ${formatBytes(blink.blob.size)} webp` : null}
          emptyText="Optional"
          busy={encoding === 'blink'}
          disabled={pending || !thumbSize}
          errors={errors.blink}
          hint="Optional eyes-closed version for haunted mode. Cropped to the thumbnail size."
          onPick={pickBlink}
          onRemove={() => {
            setBlink(null);
            setBlinkPreview(null);
            setBlinkFile(null);
            setBlinkCleared(true);
          }}
        />

        <Field name="seriesId" label="Series" errors={errors.seriesId}>
          {(p) => (
            <select {...p} className={s.select} defaultValue={initialSeries} required>
              {series.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.title}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field name="sortOrder" label="Order" errors={errors.sortOrder} hint="Position on the clothesline and in the hall">
          {(p) => <input {...p} className={s.input} type="number" inputMode="numeric" min={0} step={1} defaultValue={artwork?.sortOrder ?? 0} />}
        </Field>

        <Field name="title" label="Title" errors={errors.title} className={s.span2}>
          {(p) => (
            <input
              {...p}
              className={s.input}
              value={title}
              required
              maxLength={120}
              autoComplete="off"
              onChange={(e) => {
                setTitle(e.target.value);
                if (!slugEdited) setSlug(slugify(e.target.value));
              }}
            />
          )}
        </Field>
        <Field name="slug" label="Slug" errors={errors.slug} hint={`/artwork/${slug || '…'}`}>
          {(p) => (
            <input
              {...p}
              className={s.inputMono}
              value={slug}
              required
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => {
                setSlug(e.target.value);
                setSlugEdited(e.target.value !== '');
              }}
            />
          )}
        </Field>
        <Field name="author" label="Author" errors={errors.author}>
          {(p) => (
            <>
              <input {...p} className={s.input} list="admin-authors" defaultValue={artwork?.author ?? ''} required maxLength={120} autoComplete="off" />
              <datalist id="admin-authors">
                {authors.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field name="year" label="Year" errors={errors.year}>
          {(p) => (
            <input
              {...p}
              className={s.input}
              type="number"
              inputMode="numeric"
              min={MIN_YEAR}
              max={MAX_YEAR}
              required
              defaultValue={artwork?.year ?? new Date().getFullYear()}
            />
          )}
        </Field>
        <Field name="tags" label="Tags" errors={errors.tags} hint="Press Enter or comma to add">
          {(p) => <TagInput control={p} defaultTags={artwork?.tags ?? []} />}
        </Field>
        <Field name="description" label="Description" errors={errors.description} className={s.span2}>
          {(p) => <textarea {...p} className={s.textarea} defaultValue={artwork?.description ?? ''} maxLength={8000} rows={8} />}
        </Field>
        <Field name="isSecret" label="Secret" errors={errors.isSecret} className={s.span2} hint="Hidden from every list. Revealed on /secret after the ghost hunt.">
          {(p) => (
            <span>
              <input {...p} type="checkbox" className={s.checkbox} defaultChecked={artwork?.isSecret ?? false} />{' '}
              <span className={s.checkboxRow}>This is the secret work</span>
            </span>
          )}
        </Field>
      </div>

      <FormFooter
        state={state}
        pending={busy}
        pendingLabel={encoding ? 'Encoding…' : 'Saving…'}
        submitLabel={artwork ? 'Save artwork' : 'Create artwork'}
        status={pending ? status : null}
        cancel={
          <Link href={initialSeries ? `/admin/artworks?series=${encodeURIComponent(initialSeries)}` : '/admin/artworks'} className={s.textButton}>
            Cancel
          </Link>
        }
      />
    </form>
  );
}
