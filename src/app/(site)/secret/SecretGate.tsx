'use client';
/**
 * Locked / unlocked states of /secret (requirements 5.4, 5.5, 5.7). The section always wears the haunted tokens
 * (`data-theme="haunted"` on the element), so it reads as a dark room even in the light theme.
 */
import Link from 'next/link';
import { useEffect } from 'react';
import { Counter, Pill } from '@/components/ui/primitives';
import { currentHauntFlags } from '@/haunted/flags';
import type { ArtworkWithSeries } from '@/lib/data/types';
import { RevealImage } from '@/scene/reveal/RevealImage';
import { sound } from '@/sound';
import { GHOST_TOTAL, selectCaughtCount, useGhostStore } from '@/stores/ghosts';
import s from './secret.module.css';

export function SecretGate({ secret }: { secret: ArtworkWithSeries | null }) {
  const hydrated = useGhostStore((st) => st.hydrated);
  const unlocked = useGhostStore((st) => st.unlocked);
  const persistent = useGhostStore((st) => st.persistent);
  const count = useGhostStore(selectCaughtCount);

  useEffect(() => {
    const st = useGhostStore.getState();
    if (currentHauntFlags().demoUnlock) st.unlockAll();
    else if (!st.hydrated) st.hydrate();
  }, []);

  const revealed = hydrated && unlocked && secret !== null;
  useEffect(() => {
    if (revealed) sound.play('unlock');
  }, [revealed]);

  if (!hydrated) return <section data-theme="haunted" className={s.room} aria-busy="true" />;

  if (!unlocked) {
    return (
      <section data-theme="haunted" className={`${s.room} ${s.locked}`} data-testid="secret-locked" aria-labelledby="secret-title">
        <p className={s.mono}>
          <Counter label="SPIRITS" current={count} total={GHOST_TOTAL} className={s.counter} />
        </p>
        <h1 id="secret-title" className={s.lockedTitle}>
          The last spirit is hiding
        </h1>
        <p className={s.mono}>
          CATCH ALL 7 GHOSTS — {String(count).padStart(2, '0')} —— 07 FOUND
        </p>
        <p className={s.hint}>Some spirits only come out at night.</p>
        <p className={s.how}>
          Switch to the haunted theme with the ghost icon in the header, visit between midnight and five, or open any page
          with <code>?haunt=midnight</code>. They hide behind the paintings in the hall, on the clothesline and in the
          gallery.
        </p>
        <Link href="/?haunt=midnight" className={s.summon}>
          SUMMON THE NIGHT →
        </Link>
        {!persistent ? <p className={s.note}>This browser blocks storage, so progress will not be kept after this visit.</p> : null}
      </section>
    );
  }

  if (!secret) {
    return (
      <section data-theme="haunted" className={`${s.room} ${s.locked}`} data-testid="secret-missing">
        <h1 className={s.lockedTitle}>The last spirit has wandered off.</h1>
        <Link href="/" className={s.summon}>
          BACK TO THE HALL →
        </Link>
      </section>
    );
  }

  const { artwork, series } = secret;
  return (
    <section data-theme="haunted" className={`${s.room} ${s.revealed}`} data-testid="secret-artwork" aria-labelledby="secret-title">
      <div className={s.media}>
        <RevealImage src={artwork.imageUrl} alt={artwork.title} width={artwork.width} height={artwork.height} className={s.image} priority />
      </div>
      <div className={s.info}>
        <p className={s.mono}>
          {series.title} · SPIRITS 07 —— 07
        </p>
        <h1 id="secret-title" className={s.title}>
          {artwork.title}
        </h1>
        <div className={s.description}>
          {artwork.description.split(/\n{2,}/).map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </div>
        <dl className={s.meta}>
          <div>
            <dt>Author</dt>
            <dd>{artwork.author}</dd>
          </div>
          <div>
            <dt>Year</dt>
            <dd>{artwork.year}</dd>
          </div>
        </dl>
        {artwork.tags.length ? (
          <ul className={s.tags} aria-label="Tags">
            {artwork.tags.map((t) => (
              <li key={t}>
                <Pill>{t}</Pill>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
