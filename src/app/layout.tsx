import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Bebas_Neue, IBM_Plex_Mono, Newsreader } from 'next/font/google';
import { themeBootScript } from '@/lib/theme';
import { sceneBootScript } from '@/backdrop/enabled';
import { THEME_COLOR_HAUNTED, THEME_COLOR_LIGHT } from '@/components/site/themeColor';
import '@/styles/tokens.css';
import './globals.css';

const bebas = Bebas_Neue({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-bebas',
});

const newsreader = Newsreader({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-newsreader',
});

const plexMono = IBM_Plex_Mono({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-plex-mono',
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: {
    default: 'Haunted Gallery',
    template: '%s — Haunted Gallery',
  },
  description:
    'A gallery where artists exhibit their series: a curved 3D hall, a swaying clothesline and a haunted mode that wakes up at midnight. Built with Kiro for Kiroween 2026.',
  applicationName: 'Haunted Gallery',
  openGraph: {
    type: 'website',
    siteName: 'Haunted Gallery',
    title: 'Haunted Gallery',
    description: 'Series of works hung in a curved 3D hall. At midnight, the gallery is haunted.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR_LIGHT },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR_HAUNTED },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${bebas.variable} ${newsreader.variable} ${plexMono.variable}`}
    >
      <head>
        {/* Sets data-theme / data-motion before first paint (no flash). Mirrors resolveTheme(). */}
        <script dangerouslySetInnerHTML={{ __html: themeBootScript + sceneBootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
