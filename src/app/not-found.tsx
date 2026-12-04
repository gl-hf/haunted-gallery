import type { Metadata } from 'next';
import { Header } from '@/components/site/Header';
import { Footer } from '@/components/site/Footer';
import { SearchPalette } from '@/components/site/SearchPalette';
import { ThemeHydrator } from '@/components/site/ThemeHydrator';
import { GhostMark } from '@/components/site/icons';
import { ArrowLink } from '@/components/ui/primitives';
import s from './not-found.module.css';

export const metadata: Metadata = {
  title: 'Not found',
};

/** Rendered by the root layout only, so it brings its own header/footer. */
export default function NotFound() {
  return (
    <>
      <ThemeHydrator />
      <Header />
      <main id="main" className={s.main}>
        <GhostMark width={76} height={60} className={s.ghost} />
        <p className={s.code}>404 — NO ONE HANGS HERE</p>
        <h1 className={s.title}>This room is empty</h1>
        <p className={s.text}>Whatever was on this wall has drifted off. The rest of the gallery is still here.</p>
        <ArrowLink href="/">BACK TO THE INDEX →</ArrowLink>
      </main>
      <Footer />
      <SearchPalette />
    </>
  );
}
