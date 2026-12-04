import type { Metadata } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { DeleteButton } from '@/components/admin/DeleteButton';
import { PageHead } from '@/components/admin/Field';
import { SeriesFilter } from '@/components/admin/SeriesFilter';
import { FlashNotice } from '@/components/admin/FlashNotice';
import { guardAdminPage } from '@/components/admin/guard';
import { parseFlash } from '@/lib/admin/flash';
import { ARTWORK_COLUMNS, artworkFromRow, type ArtworkRow } from '@/lib/admin/rows';
import { loadSeriesOptions } from '@/lib/admin/queries';
import { pad2 } from '@/lib/admin/format';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = { title: 'Artworks' };

export default async function AdminArtworksPage({
  searchParams,
}: {
  searchParams: Promise<{ series?: string | string[]; saved?: string | string[]; deleted?: string | string[] }>;
}) {
  const guard = await guardAdminPage();
  if (!guard.ok) return guard.view;
  const { supabase } = guard;

  const params = await searchParams;
  const flash = parseFlash(params);
  const raw = params.series;
  const requested = Array.isArray(raw) ? raw[0] : raw;
  const series = await loadSeriesOptions(supabase);
  const filter = requested && z.guid().safeParse(requested).success && series.some((o) => o.id === requested) ? requested : null;

  let query = supabase.from('artworks').select(ARTWORK_COLUMNS);
  if (filter) query = query.eq('series_id', filter);
  const { data, error } = await query.order('sort_order').order('title');
  if (error) {
    console.error('[admin] load artworks failed:', error.code, error.message);
    throw new Error('Could not load artworks.');
  }

  const titles = new Map(series.map((o) => [o.id, o.title]));
  const order = new Map(series.map((o, i) => [o.id, i]));
  const works = ((data ?? []) as ArtworkRow[])
    .map(artworkFromRow)
    .sort((a, b) => (order.get(a.seriesId) ?? 0) - (order.get(b.seriesId) ?? 0) || a.sortOrder - b.sortOrder);
  const newHref = filter ? `/admin/artworks/new?series=${filter}` : '/admin/artworks/new';

  return (
    <>
      <PageHead
        overline={`Admin — ${pad2(works.length)} ${works.length === 1 ? 'work' : 'works'}${filter ? ` in ${titles.get(filter)}` : ''}`}
        title="Artworks"
        actions={
          series.length > 0 ? (
            <Link href={newHref} className={s.buttonPrimary}>
              New artwork
            </Link>
          ) : null
        }
      />
      <FlashNotice flash={flash} />
      <div className={s.toolbar}>
        <SeriesFilter series={series} value={filter} />
      </div>
      {series.length === 0 ? (
        <div className={s.empty}>
          <p className={s.emptyText}>Works hang in a series. Create a series first.</p>
          <Link href="/admin/series/new" className={s.button}>
            New series
          </Link>
        </div>
      ) : works.length === 0 ? (
        <div className={s.empty}>
          <p className={s.emptyText}>Nothing on the wall yet.</p>
          <Link href={newHref} className={s.button}>
            New artwork
          </Link>
        </div>
      ) : (
        <table className={s.table}>
          <thead>
            <tr>
              <th scope="col">Order</th>
              <th scope="col">
                <span className="visually-hidden">Thumbnail</span>
              </th>
              <th scope="col">Title</th>
              <th scope="col" className={s.hideNarrow}>
                Series
              </th>
              <th scope="col">Year</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {works.map((work) => (
              <tr key={work.id}>
                <td className={s.cellNum}>{pad2(work.sortOrder)}</td>
                <td>
                  {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized 512px WebP thumbnails */}
                  <img className={s.thumb} src={work.thumbUrl} alt="" width={56} height={56} loading="lazy" decoding="async" />
                </td>
                <td>
                  <Link href={`/admin/artworks/${work.id}`} className={s.rowTitle}>
                    {work.title}
                  </Link>
                  {work.isSecret ? <span className={s.secretPill}>Secret</span> : null}
                  <span className={s.rowSub}>{work.author}</span>
                </td>
                <td className={`${s.cellMono} ${s.hideNarrow}`}>{titles.get(work.seriesId) ?? '—'}</td>
                <td className={s.cellNum}>{work.year}</td>
                <td>
                  <span className={s.rowActions}>
                    <Link href={`/admin/artworks/${work.id}`} className={s.textButton}>
                      Edit
                    </Link>
                    <DeleteButton kind="artwork" id={work.id} name={work.title} />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
