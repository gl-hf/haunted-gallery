import type { Metadata } from 'next';
import { Header } from '@/components/site/Header';
import { Footer } from '@/components/site/Footer';
import { SearchPalette } from '@/components/site/SearchPalette';
import { ThemeHydrator } from '@/components/site/ThemeHydrator';
import { EmptyRoom } from '@/components/site/EmptyRoom';

export const metadata: Metadata = {
  title: 'Not found',
};

/**
 * Unmatched URLs render under the root layout only, so this page brings its own header/footer.
 * `notFound()` inside the public site uses `(site)/not-found.tsx`, which relies on the site layout instead.
 */
export default function NotFound() {
  return (
    <>
      <ThemeHydrator />
      <Header />
      <main id="main">
        <EmptyRoom />
      </main>
      <Footer />
      <SearchPalette />
    </>
  );
}
