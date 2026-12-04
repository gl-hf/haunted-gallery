'use client';
/**
 * Global "is a scene still loading?" counter read by the EntryGate preloader.
 *
 * The preloader finishes when `pending === 0` (held for a short debounce) or after a 6 s cap.
 *
 * Reporting (pick what fits; all are reference-counted, so overlapping reports are fine):
 * - Inside a `<Canvas>`: `useSceneLoading()` from `./useSceneLoading` mirrors drei's
 *   `useProgress().active` (textures/models loaded through THREE.DefaultLoadingManager, e.g.
 *   `useTexture`). It lives in its own file so the site-wide EntryGate bundle never pulls in
 *   three/drei. `<SceneCanvas>` already calls it, so scenes rendered in SceneCanvas get it for free.
 * - Anywhere (DOM): `useLoadingToken(active)` / `<LoadingToken />` holds one pending slot while
 *   mounted/active. Use it as the `loading` component of `next/dynamic` so the chunk download
 *   counts too:
 *   ```ts
 *   const Hall = dynamic(() => import('@/scene/hall/HallExperience'), { ssr: false, loading: () => <LoadingToken /> });
 *   ```
 * - Imperative: `const end = beginLoading(); ...; end()` (calling `end` twice is harmless).
 */
import { useEffect } from 'react';
import { create } from 'zustand';

interface LoadingState {
  /** Number of outstanding loading reports. */
  pending: number;
  begin: () => void;
  end: () => void;
}

export const useLoadingStore = create<LoadingState>((set) => ({
  pending: 0,
  begin: () => set((st) => ({ pending: st.pending + 1 })),
  end: () => set((st) => ({ pending: Math.max(0, st.pending - 1) })),
}));

/** Registers one pending slot; the returned function releases it (safe to call twice). */
export function beginLoading(): () => void {
  useLoadingStore.getState().begin();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    useLoadingStore.getState().end();
  };
}

/** Holds a pending slot while `active` is true and the component is mounted. */
export function useLoadingToken(active = true): void {
  useEffect(() => (active ? beginLoading() : undefined), [active]);
}

/** Component form of `useLoadingToken`, e.g. for `next/dynamic({ loading })`. */
export function LoadingToken(): null {
  useLoadingToken(true);
  return null;
}
