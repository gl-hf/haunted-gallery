import type { SeriesWithWorks } from '@/lib/data/types';
import { pad2 } from './format';
import { SfxLink } from './SfxLink';
import s from './SeriesWorksList.module.css';

/** LIST view of one series: number · thumb · title · author · year, hairline rows. */
export function SeriesWorksList({ series, className }: { series: SeriesWithWorks; className?: string }) {
  return (
    <ol className={[s.list, className].filter(Boolean).join(' ')} data-testid="series-works-list" aria-label={`Works in ${series.title}`}>
      {series.works.map((w, i) => (
        <li key={w.id} className={s.row}>
          <SfxLink href={`/artwork/${w.slug}`} className={s.link} clickSfx="enter">
            <span className={s.num}>{pad2(i + 1)}</span>
            <span className={s.thumb}>
              {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP thumb */}
              <img src={w.thumbUrl} alt="" width={w.width} height={w.height} loading="lazy" decoding="async" />
            </span>
            <span className={s.title}>{w.title}</span>
            <span className={s.author}>{w.author}</span>
            <span className={s.year}>{w.year}</span>
          </SfxLink>
        </li>
      ))}
    </ol>
  );
}
