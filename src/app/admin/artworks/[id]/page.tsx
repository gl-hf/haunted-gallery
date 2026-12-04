import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { ArtworkForm } from '@/components/admin/ArtworkForm';
import { DeleteButton } from '@/components/admin/DeleteButton';
import { PageHead } from '@/components/admin/Field';
import { guardAdminPage } from '@/components/admin/guard';
import { ARTWORK_COLUMNS, artworkFromRow, type ArtworkRow } from '@/lib/admin/rows';
import { loadAuthors, loadSeriesOptions } from '@/lib/admin/queries';
import s from '@/components/admin/admin.module.css';

export const metadata: Metadata = { title: 'Edit artwork' };

export default async function EditArtworkPage({ params }: { params: Promise<{ id: string }> }) {
  const guard = await guardAdminPage();
  if (!guard.ok) return guard.view;
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();

  const { supabase } = guard;
  const [artworkRes, series, authors] = await Promise.all([
    supabase.from('artworks').select(ARTWORK_COLUMNS).eq('id', id).maybeSingle(),
    loadSeriesOptions(supabase),
    loadAuthors(supabase),
  ]);
  if (artworkRes.error) {
    console.error('[admin] load artwork failed:', artworkRes.error.code, artworkRes.error.message);
    throw new Error('Could not load the artwork.');
  }
  if (!artworkRes.data) notFound();
  const artwork = artworkFromRow(artworkRes.data as ArtworkRow);
  const seriesTitle = series.find((o) => o.id === artwork.seriesId)?.title ?? 'Unknown series';

  return (
    <>
      <PageHead
        overline={`${seriesTitle}${artwork.isSecret ? ' — secret work' : ''}`}
        title={artwork.title}
        actions={
          <>
            {artwork.isSecret ? null : (
              <Link href={`/artwork/${artwork.slug}`} className={s.textButton} target="_blank" rel="noreferrer">
                View on site ↗
              </Link>
            )}
            <Link href={`/admin/artworks?series=${artwork.seriesId}`} className={s.backLink}>
              ← Artworks
            </Link>
          </>
        }
      />
      <ArtworkForm artwork={artwork} series={series} authors={authors} />
      <div className={s.dangerZone}>
        <p className={s.dangerText}>Deleting this work also removes its images from storage.</p>
        <DeleteButton kind="artwork" id={artwork.id} name={artwork.title} />
      </div>
    </>
  );
}
