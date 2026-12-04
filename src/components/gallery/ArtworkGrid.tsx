import type { Artwork, SeriesWithWorks } from '@/lib/data/types';
import { ArrowLink, MonoText } from '@/components/ui/primitives';
import { worksCount } from './format';
import { SfxLink } from './SfxLink';
import s from './ArtworkGrid.module.css';

/**
 * 2D grid of works grouped by series. Also the WebGL fallback for the hall and the clothesline,
 * so it must stand on its own as a full page under the header.
 */
export function ArtworkGrid({
  series,
  headings = true,
  className,
}: {
  series: SeriesWithWorks[];
  /** Show the series heading + "ENTER THE COLLECTION →" above each group. */
  headings?: boolean;
  className?: string;
}) {
  return (
    <div className={[s.root, className].filter(Boolean).join(' ')} data-testid="artwork-grid">
      {series.map((se) => (
        <section key={se.id} className={s.group} aria-labelledby={headings ? `grid-${se.slug}` : undefined} aria-label={headings ? undefined : se.title}>
          {headings ? (
            <header className={s.groupHead}>
              <div className={s.groupTitles}>
                <MonoText as="p" className={s.overline}>
                  {se.overline}
                </MonoText>
                <h2 id={`grid-${se.slug}`} className={s.groupTitle}>
                  {se.title}
                </h2>
              </div>
              <div className={s.groupMeta}>
                <MonoText className={s.count}>
                  {worksCount(se.works.length)}
                </MonoText>
                <ArrowLink href={`/series/${se.slug}`}>ENTER THE COLLECTION →</ArrowLink>
              </div>
            </header>
          ) : null}
          <ul className={s.grid}>
            {se.works.map((w) => (
              <li key={w.id}>
                <GridItem work={w} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function GridItem({ work }: { work: Artwork }) {
  return (
    <SfxLink href={`/artwork/${work.slug}`} className={s.item}>
      <span className={s.frame}>
        {/* Plain <img>: thumbs are pre-sized WebP from the seed/admin pipeline; next/image adds nothing here. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={work.thumbUrl} alt={work.title} width={work.width} height={work.height} loading="lazy" decoding="async" className={s.img} />
      </span>
      <span className={s.caption}>
        <span className={s.title}>{work.title}</span>
        <span className={s.author}>
          {work.author}, {work.year}
        </span>
      </span>
    </SfxLink>
  );
}
