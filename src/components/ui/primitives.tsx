'use client';
/**
 * CONTRACT FILE: shared UI primitives used by pages, scene overlays and admin.
 */
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import s from './primitives.module.css';
import { sound } from '@/sound';

export const pad2 = (n: number) => String(Math.max(0, Math.floor(n))).padStart(2, '0');

/** "01 —— 19" */
export function Counter({ current, total, label, className }: { current: number; total: number; label?: string; className?: string }) {
  return (
    <span className={[s.counter, className].filter(Boolean).join(' ')} aria-label={`${label ? label + ' ' : ''}${current} of ${total}`}>
      {label ? <span>{label}</span> : null}
      <span aria-hidden="true">{pad2(current)}</span>
      <span className={s.counterLine} aria-hidden="true" />
      <span aria-hidden="true">{pad2(total)}</span>
    </span>
  );
}

/** Tiny letter-spaced mono caps hint, e.g. "DRAG TO RUN THE LINE". */
export function HintLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={[s.hint, className].filter(Boolean).join(' ')}>{children}</span>;
}

export function MonoText({ children, className, as: Tag = 'span' }: { children: ReactNode; className?: string; as?: 'span' | 'p' | 'div' }) {
  return <Tag className={[s.mono, className].filter(Boolean).join(' ')}>{children}</Tag>;
}

/** 44px translucent round button (hall prev/next). */
export function RoundButton({ className, onMouseEnter, ...props }: ComponentProps<'button'>) {
  return (
    <button
      type="button"
      {...props}
      className={[s.roundButton, className].filter(Boolean).join(' ')}
      onMouseEnter={(e) => {
        sound.play('ui-short');
        onMouseEnter?.(e);
      }}
    />
  );
}

/** GALLERY / LIST segmented pill. */
export function ViewToggle<T extends string>({
  value,
  options,
  onChange,
  label = 'View',
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={[s.toggle, className].filter(Boolean).join(' ')}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={s.toggleSegment}
          aria-pressed={o.value === value}
          onClick={() => {
            if (o.value !== value) sound.play('ui-long');
            onChange(o.value);
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pill({ children, href, className }: { children: ReactNode; href?: string; className?: string }) {
  const cls = [s.pill, className].filter(Boolean).join(' ');
  return href ? (
    <Link href={href} className={cls}>
      {children}
    </Link>
  ) : (
    <span className={cls}>{children}</span>
  );
}

/** "ENTER THE COLLECTION →" style underlined mono link. */
export function ArrowLink({ href, children, className, onClick }: { href: string; children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <Link
      href={href}
      className={[s.linkArrow, className].filter(Boolean).join(' ')}
      onMouseEnter={() => sound.play('ui-short')}
      onClick={() => {
        sound.play('enter');
        onClick?.();
      }}
    >
      {children}
    </Link>
  );
}
