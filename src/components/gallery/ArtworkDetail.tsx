import type { Artwork, Series } from '@/lib/data/types';
import { RevealImage } from '@/scene/reveal/RevealImage';
import { Pill } from '@/components/ui/primitives';
import { slugify } from '@/lib/data/schemas';
import { ReadMore } from './ReadMore';
import { SfxLink } from './SfxLink';
import { ArtworkOpenSfx } from './ArtworkOpenSfx';
import { pad2 } from './format';
import s from './ArtworkDetail.module.css';

interface Props {
  artwork: Artwork;
  series: Series;
  prev: Artwork | null;
  next: Artwork | null;
  /** 1-based position in the series and series size, for the "01 / 07" caption under the image. */
  index: number;
  total: number;
}

/** Artwork page body: image column ~517px, 72px gutter, info column. */
export function ArtworkDetail({ artwork, series, prev, next, index, total }: Props) {
  const authorSlug = slugify(artwork.author);
  return (
    <article className={s.root} data-testid="artwork-detail">
      <ArtworkOpenSfx />

      <div className={s.media}>
        <div className={s.mediaSticky}>
          <RevealImage
            src={artwork.imageUrl}
            alt={`${artwork.title} by ${artwork.author}`}
            width={artwork.width}
            height={artwork.height}
            className={s.image}
            priority
          />
          <div className={s.mediaBar}>
            <span className={s.position} data-testid="artwork-position">
              <span aria-hidden="true">
                {pad2(index)} / {pad2(total)}
              </span>
              <span className="visually-hidden">
                Work {index} of {total} in this series
              </span>
            </span>
            <SfxLink href={`/?focus=${encodeURIComponent(artwork.slug)}`} className={s.monoLink} clickSfx="enter">
              VIEW IN HALL →
            </SfxLink>
          </div>
        </div>
      </div>

      <div className={s.info}>
        <SfxLink href={`/series/${series.slug}`} className={s.back} clickSfx="leave">
          ← {series.title}
        </SfxLink>

        <p className={s.seriesTitle}>{series.title}</p>
        <h1 className={s.title}>{artwork.title}</h1>

        <ReadMore text={artwork.description} className={s.description} />

        <dl className={s.meta}>
          <div className={s.metaRow}>
            <dt>Author</dt>
            <dd>
              <SfxLink href={`/artists#${authorSlug}`} className={s.metaLink}>
                {artwork.author}
              </SfxLink>
            </dd>
          </div>
          <div className={s.metaRow}>
            <dt>Year</dt>
            <dd>{artwork.year}</dd>
          </div>
          <div className={s.metaRow}>
            <dt>Series</dt>
            <dd>
              <SfxLink href={`/series/${series.slug}`} className={s.metaLink}>
                {series.title}
              </SfxLink>
            </dd>
          </div>
        </dl>

        {artwork.tags.length > 0 ? (
          <ul className={s.tags} aria-label="Tags">
            {artwork.tags.map((t) => (
              <li key={t}>
                <Pill>{t}</Pill>
              </li>
            ))}
          </ul>
        ) : null}

        <nav className={s.pager} aria-label="More from this series">
          {prev ? (
            <SfxLink href={`/artwork/${prev.slug}`} className={s.pagerLink} rel="prev">
              <span className={s.pagerLabel}>← PREV</span>
              <span className={s.pagerTitle}>{prev.title}</span>
            </SfxLink>
          ) : (
            <span />
          )}
          {next ? (
            <SfxLink href={`/artwork/${next.slug}`} className={`${s.pagerLink} ${s.pagerNext}`} rel="next">
              <span className={s.pagerLabel}>NEXT →</span>
              <span className={s.pagerTitle}>{next.title}</span>
            </SfxLink>
          ) : (
            <span />
          )}
        </nav>
      </div>
    </article>
  );
}
