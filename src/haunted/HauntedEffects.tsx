'use client';
/**
 * Everything HauntedOverlay shows while the theme is haunted (loaded lazily, never in light theme).
 */
import { useEffect } from 'react';
import { useSceneStore } from '@/stores/scene';
import { useGhostStore } from '@/stores/ghosts';
import { DomGhosts } from './DomGhosts';
import { Eyes } from './Eyes';
import { Flashlight } from './Flashlight';
import { GhostCounter } from './GhostCounter';
import { locationForPath } from './ghosts/registry';
import { retainPointerTracker } from './pointer';
import { SceneGhostButtons } from './SceneGhostButtons';
import { useHasScene, useSettled } from './useHasScene';

/** How long a hall / series page must stay without a canvas before its ghosts move to the DOM. */
const NO_SCENE_GRACE_MS = 2500;

export function HauntedEffects({ pathname }: { pathname: string }) {
  useEffect(() => retainPointerTracker(), []);
  useEffect(() => {
    if (!useGhostStore.getState().hydrated) useGhostStore.getState().hydrate();
  }, []);

  const hasScene = useHasScene(pathname);
  const webgl = useSceneStore((st) => st.webgl);
  const noSceneSettled = useSettled(!hasScene, NO_SCENE_GRACE_MS);
  const location = locationForPath(pathname);
  // Hall / clothesline ghosts live in the 3D scene; without one (no WebGL, LIST view) they move to the DOM.
  const domLocation = location === 'page' ? 'page' : location && !hasScene && (webgl === false || noSceneSettled) ? location : null;

  return (
    <>
      {hasScene ? null : <Flashlight />}
      <Eyes />
      {domLocation ? <DomGhosts key={`${pathname}:${domLocation}`} location={domLocation} /> : null}
      <SceneGhostButtons />
      <GhostCounter showSecretLink={pathname !== '/secret'} />
    </>
  );
}
