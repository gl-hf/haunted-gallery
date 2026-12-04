import type { Metadata } from 'next';
import { SfxLink } from '@/components/gallery/SfxLink';
import { pad2, worksCount } from '@/components/gallery/format';
import { loadArtists } from '../data';
import s from '../pages.module.css';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Artists',
  description: 'The artists exhibiting in the Haunted Gallery and their works.',
};

export default async function ArtistsPage() {
  const artists = await loadArtists();
  return (
    <div className={s.page}>
      <header className={s.pageHead}>
        <p className={s.overline}>{pad2(artists.length)} artists on the walls</p>
        <h1 className={s.titleXl}>Artists</h1>
      </header>

      <div className={s.artists}>
        {artists.map((a) => {
          const series = Array.from(new Set(a.works.map((w) => w.series.title)));
          return (
            <section key={a.slug} id={a.slug} className={s.artist} aria-labelledby={`artist-${a.slug}`}>
              <div className={s.artistHead}>
                <h2 id={`artist-${a.slug}`} className={s.artistName}>
                  {a.name}
                </h2>
                <p className={s.artistMeta}>
                  <span>{worksCount(a.works.length)}</span>
                  <span className={s.artistSeries}>{series.join(' · ')}</span>
                </p>
              </div>
              <ul className={s.thumbRow} aria-label={`Works by ${a.name}`}>
                {a.works.map(({ artwork }) => (
                  <li key={artwork.id}>
                    <SfxLink href={`/artwork/${artwork.slug}`} className={s.thumbLink} title={artwork.title}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP thumb */}
                      <img
                        src={artwork.thumbUrl}
                        alt={artwork.title}
                        width={artwork.width}
                        height={artwork.height}
                        loading="lazy"
                        decoding="async"
                      />
                      <span className={s.thumbCaption}>{artwork.title}</span>
                    </SfxLink>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
