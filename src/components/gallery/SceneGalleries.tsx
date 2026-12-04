'use client';
import dynamic from 'next/dynamic';
import type { SeriesWithWorks } from '@/lib/data/types';
import { WebGLBoundary } from '@/scene/shell/WebGLBoundary';
import { ArtworkGrid } from './ArtworkGrid';
import { StageScroll } from './ViewSwitch';

// Heavy three.js modules: client-only, split into their own chunks.
const HallExperience = dynamic(() => import('@/scene/hall/HallExperience'), { ssr: false, loading: () => null });
const ClotheslineExperience = dynamic(() => import('@/scene/clothesline/ClotheslineExperience'), {
  ssr: false,
  loading: () => null,
});

/** Index GALLERY view: 3D curved hall, 2D grid of every series as the fallback. */
export function HallGallery({ series }: { series: SeriesWithWorks[] }) {
  return (
    <WebGLBoundary
      fallback={
        <StageScroll>
          <ArtworkGrid series={series} />
        </StageScroll>
      }
    >
      <HallExperience series={series} />
    </WebGLBoundary>
  );
}

/** Series GALLERY view: swaying clothesline, 2D grid of the series as the fallback. */
export function ClotheslineGallery({ series }: { series: SeriesWithWorks }) {
  return (
    <WebGLBoundary
      fallback={
        <StageScroll>
          <ArtworkGrid series={[series]} />
        </StageScroll>
      }
    >
      <ClotheslineExperience series={series} />
    </WebGLBoundary>
  );
}
