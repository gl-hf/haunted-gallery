'use client';
import Link from 'next/link';
import { startTransition, useActionState, useState, type FormEvent } from 'react';
import type { Series } from '@/lib/data/types';
import { slugify } from '@/lib/data/schemas';
import { saveSeries } from '@/app/admin/actions';
import { MAX_YEAR, MIN_YEAR, type ActionState } from '@/lib/admin/forms';
import { Field } from './Field';
import { FormFooter } from './FormFooter';
import s from './admin.module.css';

/**
 * Create / edit a series. The slug follows the title until it is edited by hand.
 * New series default to `defaultSortOrder` (after the last one); editing keeps the stored order.
 */
export function SeriesForm({ series, defaultSortOrder = 0 }: { series?: Series; defaultSortOrder?: number }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(saveSeries, null);
  const [title, setTitle] = useState(series?.title ?? '');
  const [slug, setSlug] = useState(series?.slug ?? '');
  const [slugEdited, setSlugEdited] = useState(Boolean(series));
  const errors = state && !state.ok ? (state.fieldErrors ?? {}) : {};

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    // Submitting through a transition (instead of `action=`) keeps the typed values when the server returns errors.
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form className={s.form} onSubmit={onSubmit} noValidate aria-busy={pending}>
      {series ? <input type="hidden" name="id" value={series.id} /> : null}
      <div className={s.formGrid}>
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
        <Field name="slug" label="Slug" errors={errors.slug} hint={`/series/${slug || '…'}`}>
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
        <Field name="overline" label="Overline" errors={errors.overline} hint="Small caps line above the title, e.g. ERA 01 — 2025">
          {(p) => <input {...p} className={s.input} defaultValue={series?.overline ?? ''} maxLength={80} autoComplete="off" />}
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
              defaultValue={series?.year ?? new Date().getFullYear()}
            />
          )}
        </Field>
        <Field name="sortOrder" label="Order" errors={errors.sortOrder} hint="Lower numbers hang first">
          {(p) => <input {...p} className={s.input} type="number" inputMode="numeric" min={0} step={1} defaultValue={series?.sortOrder ?? defaultSortOrder} />}
        </Field>
        <Field name="description" label="Description" errors={errors.description} className={s.span2}>
          {(p) => <textarea {...p} className={s.textarea} defaultValue={series?.description ?? ''} maxLength={4000} rows={7} />}
        </Field>
      </div>
      <FormFooter
        state={state}
        pending={pending}
        pendingLabel="Saving…"
        submitLabel={series ? 'Save series' : 'Create series'}
        cancel={
          <Link href="/admin/series" className={s.textButton}>
            Cancel
          </Link>
        }
      />
    </form>
  );
}
