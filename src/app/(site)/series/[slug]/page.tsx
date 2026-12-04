import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ClotheslineGallery } from '@/components/gallery/SceneGalleries';
import { SeriesWorksList } from '@/components/gallery/SeriesWorksList';
import { ViewSwitch } from '@/components/gallery/ViewSwitch';
import { ArrowLink } from '@/components/ui/primitives';
import { worksCount } from '@/components/gallery/format';
import { loadAllSeries, loadSeries } from '../../data';
import s from '../../pages.module.css';

export const revalidate = 60;

export async function generateStaticParams() {
  const series = await loadAllSeries();
  return series.map((se) => ({ slug: se.slug }));
}

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const series = await loadSeries(slug);
  if (!series) return { title: 'Series not found' };
  const cover = series.works[0];
  return {
    title: series.title,
    description: series.description,
    openGraph: cover ? { images: [{ url: cover.imageUrl, width: cover.width, height: cover.height }] } : undefined,
  };
}

export default async function SeriesPage({ params }: Params) {
  const { slug } = await params;
  const series = await loadSeries(slug);
  if (!series) notFound();

  return (
    <>
      <h1 className="visually-hidden">{series.title}</h1>
      <ViewSwitch
        label="Series view"
        gallery={<ClotheslineGallery series={series} />}
        list={
          <div className={s.container}>
            <header className={s.seriesHead}>
              <div>
                <p className={s.overline}>{series.overline}</p>
                <p className={s.titleLg} aria-hidden="true">
                  {series.title}
                </p>
              </div>
              <div className={s.seriesAside}>
                <p className={s.intro}>{series.description}</p>
                <p className={s.metaLine}>
                  <span>{worksCount(series.works.length)}</span>
                  <ArrowLink href="/?view=list">← ALL SERIES</ArrowLink>
                </p>
              </div>
            </header>
            <SeriesWorksList series={series} />
          </div>
        }
      />
    </>
  );
}
