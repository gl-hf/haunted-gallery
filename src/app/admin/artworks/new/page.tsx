import type { Metadata } from 'next';
import Link from 'next/link';
import { ArtworkForm } from '@/components/admin/ArtworkForm';
import { PageHead } from '@/components/admin/Field';
import { guardAdminPage } from '@/components/admin/guard';
import { loadAuthors, loadNextArtworkOrders, loadSeriesOptions } from '@/lib/admin/queries';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = { title: 'New artwork' };

export default async function NewArtworkPage({ searchParams }: { searchParams: Promise<{ series?: string | string[] }> }) {
  const guard = await guardAdminPage();
  if (!guard.ok) return guard.view;
  const { supabase } = guard;

  const raw = (await searchParams).series;
  const requested = (Array.isArray(raw) ? raw[0] : raw) ?? null;
  const [series, authors, nextSortOrders] = await Promise.all([loadSeriesOptions(supabase), loadAuthors(supabase), loadNextArtworkOrders(supabase)]);
  const back = requested && series.some((o) => o.id === requested) ? `/admin/artworks?series=${requested}` : '/admin/artworks';

  return (
    <>
      <PageHead
        overline="Artworks — new"
        title="New artwork"
        actions={
          <Link href={back} className={s.backLink}>
            ← Artworks
          </Link>
        }
      />
      {series.length === 0 ? (
        <div className={s.empty}>
          <p className={s.emptyText}>Works hang in a series. Create a series first.</p>
          <Link href="/admin/series/new" className={s.button}>
            New series
          </Link>
        </div>
      ) : (
        <ArtworkForm series={series} authors={authors} defaultSeriesId={requested} nextSortOrders={nextSortOrders} />
      )}
    </>
  );
}
