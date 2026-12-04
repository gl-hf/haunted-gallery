'use client';
import { useState, type MouseEvent } from 'react';
import type { SeriesWithWorks } from '@/lib/data/types';
import { SfxLink } from './SfxLink';
import { worksCaption } from './format';
import s from './SeriesList.module.css';

interface Preview {
  src: string;
  x: number;
  y: number;
}

/** Hairline rows: overline + display title left, "N WORKS — TAP TO OPEN" right. Hover floats a thumb. */
export function SeriesList({ series, className }: { series: SeriesWithWorks[]; className?: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);

  const track = (se: SeriesWithWorks) => (e: MouseEvent<HTMLAnchorElement>) => {
    const cover = se.works[0];
    if (!cover) return;
    setPreview({ src: cover.thumbUrl, x: e.clientX, y: e.clientY });
  };

  return (
    <div className={[s.root, className].filter(Boolean).join(' ')}>
      <ol className={s.list} data-testid="series-list" onMouseLeave={() => setPreview(null)}>
        {series.map((se) => (
          <li key={se.id} className={s.row}>
            <SfxLink
              href={`/series/${se.slug}`}
              className={s.link}
              clickSfx="enter"
              onMouseEnter={track(se)}
              onMouseMove={track(se)}
              onFocus={() => setPreview(null)}
            >
              <span className={s.titles}>
                <span className={s.overline}>{se.overline}</span>
                <span className={s.title}>{se.title}</span>
              </span>
              <span className={s.count}>{worksCaption(se.works.length)}</span>
            </SfxLink>
          </li>
        ))}
      </ol>
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- decorative cursor preview of a pre-sized thumb
        <img
          src={preview.src}
          alt=""
          aria-hidden="true"
          className={s.preview}
          style={{ transform: `translate3d(${preview.x + 24}px, ${preview.y - 90}px, 0)` }}
        />
      ) : null}
    </div>
  );
}
