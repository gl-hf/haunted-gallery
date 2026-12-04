'use client';
/**
 * Series page GALLERY view (spec immersive-scene §7–8): the clothesline scene plus its DOM overlay.
 * Loaded with `next/dynamic({ ssr: false })` inside `<WebGLBoundary>` by `ClotheslineGallery`, mounted
 * in the fixed `.stage` below the header (the GALLERY/LIST toggle sits above it, top-right).
 */
import { useCallback, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import type { Artwork, SeriesWithWorks } from '@/lib/data/types';
import { SceneCanvas, useIsHaunted } from '@/scene/shell/SceneCanvas';
import { sound } from '@/sound';
import { backdropLive, useBackdropStore } from '@/stores/backdrop';
import { ClotheslineOverlay } from './ClotheslineOverlay';
import { ClotheslineScene } from './ClotheslineScene';
import { CAMERA_Z, FOV } from './layout';
import { useLineStore } from './lineStore';

const CAMERA = { position: [0, 0, CAMERA_Z] as [number, number, number], fov: FOV, near: 1, far: 80 };

export function ClotheslineExperience({ series }: { series: SeriesWithWorks }) {
  const router = useRouter();
  const haunted = useIsHaunted();
  const works = useMemo(() => series.works.filter((w) => !w.isSecret), [series.works]);
  // Remount the scene (fresh layout + controller) only when the hanging works actually change.
  const layoutKey = works.map((w) => `${w.id}:${w.width}x${w.height}`).join('|');

  // The page backdrop shows behind the line while it is mounted (pan stays 0).
  useEffect(() => {
    backdropLive.pan = 0;
    useBackdropStore.getState().setVisible(true);
    return () => useBackdropStore.getState().setVisible(false);
  }, []);

  useEffect(() => {
    useLineStore.setState({ index: 0, request: null });
  }, [series.id]);

  const open = useCallback(
    (w: Artwork) => {
      sound.play('enter');
      router.push(`/artwork/${w.slug}`);
    },
    [router],
  );
  const prefetch = useCallback((w: Artwork) => router.prefetch(`/artwork/${w.slug}`), [router]);

  return (
    <>
      {/* Bloom only on the rich-black haunted background; on the light background it would wash out. */}
      <SceneCanvas bloom={haunted} transparent camera={CAMERA} label={`${series.title}: ${works.length} works hanging on a clothesline`}>
        <ClotheslineScene key={layoutKey} works={works} revealKey={series.id} onOpen={open} onPrefetch={prefetch} />
      </SceneCanvas>
      <ClotheslineOverlay title={series.title} works={works} />
    </>
  );
}

export default ClotheslineExperience;
