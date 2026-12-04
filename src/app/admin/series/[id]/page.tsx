import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { DeleteButton } from '@/components/admin/DeleteButton';
import { PageHead } from '@/components/admin/Field';
import { SeriesForm } from '@/components/admin/SeriesForm';
import { guardAdminPage } from '@/components/admin/guard';
import { SERIES_COLUMNS, seriesFromRow, type SeriesRow } from '@/lib/admin/rows';
import { pad2 } from '@/lib/admin/format';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = { title: 'Edit series' };

export default async function EditSeriesPage({ params }: { params: Promise<{ id: string }> }) {
  const guard = await guardAdminPage();
  if (!guard.ok) return guard.view;
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();

  const { supabase } = guard;
  const [seriesRes, countRes] = await Promise.all([
    supabase.from('series').select(SERIES_COLUMNS).eq('id', id).maybeSingle(),
    supabase.from('artworks').select('id', { count: 'exact', head: true }).eq('series_id', id),
  ]);
  if (seriesRes.error) {
    console.error('[admin] load series failed:', seriesRes.error.code, seriesRes.error.message);
    throw new Error('Could not load the series.');
  }
  // The count drives the delete warning, so a failed count must not read as "0 works".
  if (countRes.error) {
    console.error('[admin] count series works failed:', countRes.error.code, countRes.error.message);
    throw new Error('Could not count the works in this series.');
  }
  if (!seriesRes.data) notFound();
  const series = seriesFromRow(seriesRes.data as SeriesRow);
  const works = countRes.count ?? 0;

  return (
    <>
      <PageHead
        overline={`Series — ${pad2(works)} ${works === 1 ? 'work' : 'works'}`}
        title={series.title}
        actions={
          <>
            <Link href={`/series/${series.slug}`} className={s.textButton} target="_blank" rel="noreferrer">
              View on site ↗
            </Link>
            <Link href="/admin/series" className={s.backLink}>
              ← Series
            </Link>
          </>
        }
      />
      <SeriesForm series={series} />
      <div className={s.dangerZone}>
        <p className={s.dangerText}>
          Deleting this series also deletes its {works} {works === 1 ? 'work' : 'works'} and their images.
        </p>
        <DeleteButton
          kind="series"
          id={series.id}
          name={series.title}
          confirmLabel={works > 0 ? `CONFIRM? DELETES ${works} ${works === 1 ? 'WORK' : 'WORKS'}` : 'CONFIRM DELETE?'}
        />
      </div>
    </>
  );
}
