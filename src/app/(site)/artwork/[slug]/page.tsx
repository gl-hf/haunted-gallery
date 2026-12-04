import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArtworkDetail } from '@/components/gallery/ArtworkDetail';
import { loadAllSeries, loadArtwork, loadSeries } from '../../data';

export const revalidate = 60;

export async function generateStaticParams() {
  const series = await loadAllSeries();
  return series.flatMap((se) => se.works.map((w) => ({ slug: w.slug })));
}

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const found = await loadArtwork(slug);
  if (!found) return { title: 'Artwork not found' };
  const { artwork, series } = found;
  return {
    title: `${artwork.title} — ${series.title}`,
    description: artwork.description.slice(0, 180) || `${artwork.title} by ${artwork.author}, ${artwork.year}.`,
    openGraph: {
      title: artwork.title,
      images: [{ url: artwork.imageUrl, width: artwork.width, height: artwork.height, alt: artwork.title }],
    },
  };
}

export default async function ArtworkPage({ params }: Params) {
  const { slug } = await params;
  const found = await loadArtwork(slug);
  if (!found) notFound();
  const { artwork, series } = found;

  const full = await loadSeries(series.slug);
  const works = full?.works ?? [artwork];
  const i = Math.max(
    0,
    works.findIndex((w) => w.id === artwork.id),
  );

  return (
    <ArtworkDetail
      artwork={artwork}
      series={series}
      prev={i > 0 ? works[i - 1] : null}
      next={i < works.length - 1 ? works[i + 1] : null}
      index={i + 1}
      total={works.length}
    />
  );
}
