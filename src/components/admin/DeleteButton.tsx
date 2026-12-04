'use client';
import { useState, useTransition } from 'react';
import { deleteArtwork, deleteSeries } from '@/app/admin/actions';
import { ConfirmButton } from './ConfirmButton';
import s from './admin.module.css';

/** Delete with a confirm step. The action redirects on success; failures are shown inline. */
export function DeleteButton({
  kind,
  id,
  name,
  confirmLabel,
}: {
  kind: 'series' | 'artwork';
  id: string;
  /** Used for the accessible label, e.g. "Delete series First Haunting". */
  name: string;
  confirmLabel?: string;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className={s.rowActions}>
      {error ? (
        <span className={s.error} role="alert">
          {error}
        </span>
      ) : null}
      <ConfirmButton
        aria-label={`Delete ${kind} ${name}`}
        confirmLabel={confirmLabel}
        disabled={pending}
        onConfirm={() => {
          setError(null);
          startTransition(async () => {
            const result = kind === 'series' ? await deleteSeries(id) : await deleteArtwork(id);
            if (result && !result.ok) setError(result.message);
          });
        }}
      >
        {pending ? 'DELETING…' : 'DELETE'}
      </ConfirmButton>
    </span>
  );
}
