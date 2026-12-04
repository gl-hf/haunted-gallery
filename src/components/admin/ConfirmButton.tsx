'use client';
import { useEffect, useState, type ReactNode } from 'react';
import s from './admin.module.css';

export const CONFIRM_TIMEOUT_MS = 4000;

/**
 * Two-step destructive button: the first click arms it ("CONFIRM DELETE?") for 4 seconds,
 * a second click within that window calls `onConfirm`.
 */
export function ConfirmButton({
  children = 'DELETE',
  confirmLabel = 'CONFIRM DELETE?',
  onConfirm,
  timeoutMs = CONFIRM_TIMEOUT_MS,
  disabled,
  className,
  'aria-label': ariaLabel,
}: {
  children?: ReactNode;
  confirmLabel?: ReactNode;
  onConfirm: () => void;
  timeoutMs?: number;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), timeoutMs);
    return () => window.clearTimeout(t);
  }, [armed, timeoutMs]);

  return (
    <button
      type="button"
      className={[s.textButton, className].filter(Boolean).join(' ')}
      data-armed={armed}
      disabled={disabled}
      aria-label={armed ? undefined : ariaLabel}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && armed) setArmed(false);
      }}
    >
      <span aria-live="polite">{armed ? confirmLabel : children}</span>
    </button>
  );
}
