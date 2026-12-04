import { HallGallery } from '@/components/gallery/SceneGalleries';
import { SeriesList } from '@/components/gallery/SeriesList';
import { ViewSwitch } from '@/components/gallery/ViewSwitch';
import { pad2 } from '@/components/gallery/format';
import { loadAllSeries } from './data';
import s from './pages.module.css';

export const revalidate = 60;

export default async function IndexPage() {
  const series = await loadAllSeries();
  return (
    <>
      <h1 className="visually-hidden">Haunted Gallery — Index</h1>
      <ViewSwitch
        label="Index view"
        gallery={<HallGallery series={series} />}
        list={
          <div className={s.container}>
            <p className={s.overline}>
              Index — {pad2(series.length)} series on view
            </p>
            <SeriesList series={series} />
          </div>
        }
      />
    </>
  );
}
