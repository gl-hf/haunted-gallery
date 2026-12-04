'use client';
/**
 * `useSceneLoading()`: call inside a `<Canvas>` to report three/drei loader activity
 * (drei `useProgress().active`) to the EntryGate preloader via `useLoadingStore`.
 * `<SceneCanvas>` calls it already; extra calls are harmless (reference-counted).
 */
import { useProgress } from '@react-three/drei';
import { useLoadingToken } from './loadingStore';

export function useSceneLoading(): void {
  const active = useProgress((st) => st.active);
  useLoadingToken(active);
}
