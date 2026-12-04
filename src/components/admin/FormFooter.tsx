import type { ReactNode } from 'react';
import type { ActionState } from '@/lib/admin/forms';
import s from './admin.module.css';

/** Sticky save bar: status / error message on the left, cancel + submit on the right. */
export function FormFooter({
  state,
  pending,
  pendingLabel,
  submitLabel,
  cancel,
  status,
}: {
  state: ActionState;
  pending: boolean;
  pendingLabel: string;
  submitLabel: string;
  cancel?: ReactNode;
  /** Overrides the idle/pending message (e.g. upload progress). */
  status?: string | null;
}) {
  const error = state && !state.ok ? state.message : null;
  const message = status ?? (pending ? pendingLabel : error ?? 'Changes go live after saving');
  return (
    <div className={s.formFooter}>
      <p className={s.formMessage} data-tone={!pending && !status && error ? 'error' : undefined} role="status" aria-live="polite">
        {message}
      </p>
      <div className={s.footerActions}>
        {cancel}
        <button type="submit" className={s.buttonPrimary} disabled={pending}>
          {pending ? pendingLabel : submitLabel}
        </button>
      </div>
    </div>
  );
}
