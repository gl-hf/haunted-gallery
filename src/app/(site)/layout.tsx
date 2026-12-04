import type { ReactNode } from 'react';
import { Header } from '@/components/site/Header';
import { Footer } from '@/components/site/Footer';
import { SearchPalette } from '@/components/site/SearchPalette';
import { ThemeHydrator } from '@/components/site/ThemeHydrator';
import { EntryGate } from '@/scene/shell/EntryGate';
import { HauntedOverlay } from '@/haunted/HauntedOverlay';
import { SoundBridge } from '@/sound/SoundBridge';
import { BackdropHost } from '@/backdrop/BackdropHost';

/**
 * Public site shell. Full-viewport scene pages mark their stage with `data-fullbleed`;
 * globals.css then locks document scroll and hides the footer, so one layout serves both kinds of page.
 */
export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ThemeHydrator />
      <Header />
      <BackdropHost />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
      <Footer />
      <SearchPalette />
      <HauntedOverlay />
      <SoundBridge />
      <EntryGate />
    </>
  );
}
