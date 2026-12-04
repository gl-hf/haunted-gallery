import type { Metadata } from 'next';
import { ArtworkGrid } from '@/components/gallery/ArtworkGrid';
import { SeriesList } from '@/components/gallery/SeriesList';
import { pad2 } from '@/components/gallery/format';
import { loadAllSeries } from '../data';
import s from '../pages.module.css';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Gallery',
  description: 'Every series in the Haunted Gallery, and every work in them.',
};

export default async function GalleryPage() {
  const series = await loadAllSeries();
  const total = series.reduce((n, se) => n + se.works.length, 0);
  return (
    <div className={s.page}>
      <header className={s.pageHead}>
        <p className={s.overline}>
          {pad2(series.length)} series — {pad2(total)} works
        </p>
        <h1 className={s.titleLg}>Gallery</h1>
        <p className={s.intro}>
          Ghost eras hung in order, from the first haunting to the crew of spirits. Open a series to see it on the line,
          or scroll down for every work at once.
        </p>
      </header>

      <section aria-label="Series" className={s.section}>
        <SeriesList series={series} />
      </section>

      <section aria-labelledby="all-works" className={s.section}>
        <h2 id="all-works" className={s.sectionLabel}>
          All works
        </h2>
        <ArtworkGrid series={series} />
      </section>
    </div>
  );
}
