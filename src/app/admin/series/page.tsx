import type { Metadata } from 'next';
import Link from 'next/link';
import { DeleteButton } from '@/components/admin/DeleteButton';
import { PageHead } from '@/components/admin/Field';
import { FlashNotice } from '@/components/admin/FlashNotice';
import { guardAdminPage } from '@/components/admin/guard';
import { parseFlash } from '@/lib/admin/flash';
import { SERIES_COLUMNS, seriesFromRow, type SeriesRow } from '@/lib/admin/rows';
import { pad2 } from '@/lib/admin/format';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = { title: 'Series' };

export default async function AdminSeriesPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string | string[]; deleted?: string | string[] }>;
}) {
  const guard = await guardAdminPage();
  if (!guard.ok) return guard.view;
  const { supabase } = guard;

  const [seriesRes, worksRes] = await Promise.all([
    supabase.from('series').select(SERIES_COLUMNS).order('sort_order').order('title'),
    supabase.from('artworks').select('series_id'),
  ]);
  const loadError = seriesRes.error ?? worksRes.error;
  if (loadError) {
    console.error('[admin] load series list failed:', loadError.code, loadError.message);
    throw new Error('Could not load series.');
  }
  const flash = parseFlash(await searchParams);

  const series = ((seriesRes.data ?? []) as SeriesRow[]).map(seriesFromRow);
  const counts = new Map<string, number>();
  for (const w of (worksRes.data ?? []) as { series_id: string }[]) counts.set(w.series_id, (counts.get(w.series_id) ?? 0) + 1);

  return (
    <>
      <PageHead
        overline={`Admin — ${pad2(series.length)} series`}
        title="Series"
        actions={
          <Link href="/admin/series/new" className={s.buttonPrimary}>
            New series
          </Link>
        }
      />
      <FlashNotice flash={flash} />
      {series.length === 0 ? (
        <div className={s.empty}>
          <p className={s.emptyText}>No series yet. Create one, then hang works in it.</p>
          <Link href="/admin/series/new" className={s.button}>
            New series
          </Link>
        </div>
      ) : (
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">Title</th>
              <th scope="col" className={s.hideNarrow}>
                Slug
              </th>
              <th scope="col">Year</th>
              <th scope="col">Works</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {series.map((item) => {
              const works = counts.get(item.id) ?? 0;
              return (
                <tr key={item.id}>
                  <td className={s.cellNum}>{pad2(item.sortOrder)}</td>
                  <td>
                    <Link href={`/admin/series/${item.id}`} className={s.rowTitle}>
                      {item.title}
                    </Link>
                    {item.overline ? <span className={s.rowSub}>{item.overline}</span> : null}
                  </td>
                  <td className={`${s.cellMono} ${s.hideNarrow}`}>{item.slug}</td>
                  <td className={s.cellNum}>{item.year}</td>
                  <td className={s.cellNum}>
                    <Link href={`/admin/artworks?series=${item.id}`} className={s.textButton}>
                      {pad2(works)} {works === 1 ? 'work' : 'works'}
                    </Link>
                  </td>
                  <td>
                    <span className={s.rowActions}>
                      <Link href={`/admin/series/${item.id}`} className={s.textButton}>
                        Edit
                      </Link>
                      <DeleteButton
                        kind="series"
                        id={item.id}
                        name={item.title}
                        confirmLabel={works > 0 ? `CONFIRM? DELETES ${works} ${works === 1 ? 'WORK' : 'WORKS'}` : 'CONFIRM DELETE?'}
                      />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
