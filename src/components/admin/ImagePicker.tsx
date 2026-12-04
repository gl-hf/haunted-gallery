'use client';
import { useRef } from 'react';
import s from './admin.module.css';

/**
 * File picker with a thumbnail preview. The file input has no `name`: files never go to the server action,
 * the form uploads the encoded WebP files to Storage first.
 */
export function ImagePicker({
  id,
  label,
  previewUrl,
  previewAlt,
  meta,
  emptyText,
  busy,
  disabled,
  errors,
  hint,
  onPick,
  onRemove,
}: {
  id: string;
  label: string;
  previewUrl: string | null;
  previewAlt: string;
  meta?: string | null;
  emptyText: string;
  busy?: boolean;
  disabled?: boolean;
  errors?: string[];
  hint?: string;
  onPick: (file: File) => void;
  onRemove?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const hasError = Boolean(errors?.length);
  const describedBy = [hint ? `${id}-hint` : null, hasError ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={s.field}>
      <span className={s.label} id={`${id}-label`}>
        {label}
      </span>
      <div className={s.imageField}>
        <div className={s.preview} aria-busy={busy}>
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- blob: previews and pre-sized storage thumbs
            <img src={previewUrl} alt={previewAlt} />
          ) : (
            <span className={s.previewEmpty}>{busy ? 'Encoding…' : emptyText}</span>
          )}
        </div>
        <div className={s.imageMeta}>
          {meta ? <span className={s.metaText}>{busy ? 'Encoding…' : meta}</span> : null}
          <input
            ref={input}
            id={id}
            type="file"
            accept="image/*"
            className={s.fileInput}
            disabled={disabled || busy}
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Reset so picking the same file again still fires `change`.
              e.target.value = '';
              if (file) onPick(file);
            }}
          />
          <button
            type="button"
            id={`${id}-button`}
            className={s.button}
            aria-labelledby={`${id}-button ${id}-label`}
            aria-describedby={describedBy}
            disabled={disabled || busy}
            onClick={() => input.current?.click()}
          >
            {previewUrl ? 'Replace image' : 'Choose image'}
          </button>
          {onRemove && previewUrl ? (
            <button type="button" className={s.textButton} onClick={onRemove} disabled={busy}>
              Remove
            </button>
          ) : null}
          {hint ? (
            <p id={`${id}-hint`} className={s.hint}>
              {hint}
            </p>
          ) : null}
          {hasError ? (
            <p id={`${id}-error`} className={s.error} role="alert">
              {errors!.join(' · ')}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
