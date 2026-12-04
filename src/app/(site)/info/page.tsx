import type { Metadata } from 'next';
import Link from 'next/link';
import { GhostMark } from '@/components/site/icons';
import s from './info.module.css';

export const metadata: Metadata = {
  title: 'Info',
  description: 'About the Haunted Gallery: a place for artists to exhibit series, built with Kiro for Kiroween 2026.',
};

const HOW_TO_HAUNT = [
  { k: '01', t: 'Press the theme icon in the header (the sun).' },
  { k: '02', t: 'Or visit between midnight and five in the morning.' },
  { k: '03', t: 'Or open any page with ?haunt=midnight.' },
  { k: '04', t: 'Then find the seven spirits hiding behind the paintings.' },
];

export default function InfoPage() {
  return (
    <div className={s.page}>
      <section className={s.hero} aria-labelledby="info-title">
        <h1 id="info-title" className={s.heroTitle} aria-label="“Haunted” Gallery">
          <span className={s.quoted}>“Haunted”</span>
          <span className={s.split}>
            <span className={s.left}>Gal</span>
            <span className={s.figure} aria-hidden="true">
              <GhostMark width={260} height={206} className={s.ghost} />
              <span className={s.shadow} />
            </span>
            <span className={s.right}>lery</span>
          </span>
        </h1>
      </section>

      <div className={s.bio}>
        <p>
          The Haunted Gallery is a place for artists to exhibit their work as series. Each series hangs in a curved hall
          you can walk round, and on a clothesline that sways when you drag it.
        </p>
        <p className={s.fade}>
          It was built for Kiroween 2026 with Kiro: requirements, design and tasks written as specs, steering files that
          keep the design system honest, and hooks that guard the tokens and run the tests on every save.
        </p>

        <h2 className={s.label}>After midnight</h2>
        <p>
          At midnight the lights go out. The walls turn rich black, your cursor becomes a flashlight, eyes follow you
          from the corners and some portraits blink. Seven Kiro ghosts hide behind the paintings. Catch them all and a
          secret work appears. The sound changes too: the music drops away and a low drone and the wind come in.
        </p>

        <h2 className={s.label}>How to haunt</h2>
        <ol className={s.howTo}>
          {HOW_TO_HAUNT.map((h) => (
            <li key={h.k}>
              <span className={s.howKey}>{h.k}</span>
              <span>{h.t}</span>
            </li>
          ))}
        </ol>
        <p className={s.tryIt}>
          <Link href="/?haunt=midnight">TRY IT NOW →</Link>
        </p>

        <h2 className={s.label}>Credits</h2>
        <dl className={s.credits}>
          <div>
            <dt>Type</dt>
            <dd>Bebas Neue, Newsreader and IBM Plex Mono, all under the SIL Open Font License.</dd>
          </div>
          <div>
            <dt>3D</dt>
            <dd>three.js with React Three Fiber and drei.</dd>
          </div>
          <div>
            <dt>Sound</dt>
            <dd>Tone.js. Every sound is synthesised in the browser, and nothing plays until you choose to enter with sound.</dd>
          </div>
          <div>
            <dt>Built with</dt>
            <dd>Kiro specs, hooks and steering. Next.js, Supabase.</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
