import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHead } from '@/components/admin/Field';
import { SeriesForm } from '@/components/admin/SeriesForm';
import { guardAdminPage } from '@/components/admin/guard';
import { loadNextSeriesOrder } from '@/lib/admin/queries';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = { title: 'New series' };

export default async function NewSeriesPage() {
  const guard = await guardAdminPage();
  if (!guard.ok) return guard.view;
  const nextSortOrder = await loadNextSeriesOrder(guard.supabase);
  return (
    <>
      <PageHead
        overline="Series — new"
        title="New series"
        actions={
          <Link href="/admin/series" className={s.backLink}>
            ← Series
          </Link>
        }
      />
      <SeriesForm defaultSortOrder={nextSortOrder} />
    </>
  );
}
