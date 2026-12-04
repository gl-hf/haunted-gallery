'use client';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import s from './admin.module.css';

/** Series select for /admin/artworks; the filter lives in `?series=<id>`. */
export function SeriesFilter({ series, value }: { series: { id: string; title: string }[]; value: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className={s.checkboxRow}>
      <span className={s.label}>Series</span>
      <select
        className={s.inlineSelect}
        value={value ?? ''}
        aria-busy={pending}
        onChange={(e) => {
          const v = e.target.value;
          startTransition(() => router.push(v ? `/admin/artworks?series=${encodeURIComponent(v)}` : '/admin/artworks'));
        }}
      >
        <option value="">All series</option>
        {series.map((item) => (
          <option key={item.id} value={item.id}>
            {item.title}
          </option>
        ))}
      </select>
    </label>
  );
}
