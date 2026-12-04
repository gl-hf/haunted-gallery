import type { ReactNode } from 'react';
import s from './admin.module.css';

export interface FieldControlProps {
  id: string;
  name: string;
  'aria-invalid': boolean | undefined;
  'aria-describedby': string | undefined;
}

/**
 * Hairline form row: mono label on the left, control on the right, hint and error below.
 * `children` receives the a11y props to spread on the control.
 */
export function Field({
  name,
  label,
  hint,
  errors,
  className,
  children,
}: {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  errors?: string[];
  className?: string;
  children: (props: FieldControlProps) => ReactNode;
}) {
  const id = `field-${name}`;
  const hasError = Boolean(errors && errors.length > 0);
  const describedBy = [hint ? `${id}-hint` : null, hasError ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={[s.field, className].filter(Boolean).join(' ')}>
      <label htmlFor={id} className={s.label}>
        {label}
      </label>
      {children({ id, name, 'aria-invalid': hasError || undefined, 'aria-describedby': describedBy })}
      {hint ? (
        <p id={`${id}-hint`} className={s.hint}>
          {hint}
        </p>
      ) : null}
      {hasError ? (
        <p id={`${id}-error`} className={s.error}>
          {errors!.join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

/** Page title block with mono overline, display title and right-aligned actions. */
export function PageHead({ overline, title, actions }: { overline: ReactNode; title: ReactNode; actions?: ReactNode }) {
  return (
    <div className={s.pageHead}>
      <div className={s.pageHeadText}>
        <p className={s.overline}>{overline}</p>
        <h1 className={s.title}>{title}</h1>
      </div>
      {actions ? <div className={s.headActions}>{actions}</div> : null}
    </div>
  );
}
