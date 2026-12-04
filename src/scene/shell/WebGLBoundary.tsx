'use client';
/**
 * <WebGLBoundary fallback={<ArtworkGrid … />}>{3D experience}</WebGLBoundary>
 *
 * Decides between the 3D tree and its 2D fallback:
 *  1. SSR / hydration (detection not run yet): a neutral full-viewport placeholder
 *     (`data-testid="scene-placeholder"`, background `var(--bg)`). This avoids flashing the
 *     grid on capable machines. Client-side navigations skip the placeholder (result is cached).
 *  2. `detectWebGL()` true → `children`; false (or `?webgl=0`) → `fallback`.
 *  3. If the 3D tree throws (context creation failure, shader compile error rethrown by R3F, …)
 *     or a `webglcontextlost` event reaches the wrapper, it switches to `fallback` for good.
 *
 * The result is mirrored into `useSceneStore.webgl` (`null` until detected).
 * The 3D container itself carries `data-testid="scene-root"` (see SceneCanvas).
 */
import { Component, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ErrorInfo, type ReactNode } from 'react';
import { useSceneStore } from '@/stores/scene';
import { detectWebGL } from './detectWebGL';
import s from './shell.module.css';

const noopSubscribe = () => () => {};
const getServerSnapshot = (): boolean | null => null;

class SceneErrorBoundary extends Component<{ fallback: ReactNode; onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.warn('[WebGLBoundary] 3D scene failed, showing 2D fallback.', error, info.componentStack);
    this.props.onError();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function WebGLBoundary({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  const supported = useSyncExternalStore(noopSubscribe, detectWebGL, getServerSnapshot);
  const [failed, setFailed] = useState(false);
  const setWebgl = useSceneStore((st) => st.setWebgl);
  const wrapRef = useRef<HTMLDivElement>(null);

  const fail = useCallback(() => {
    setFailed(true);
    setWebgl(false);
  }, [setWebgl]);

  useEffect(() => {
    if (supported !== null) setWebgl(supported && !failed);
  }, [supported, failed, setWebgl]);

  // webglcontextlost does not bubble, so listen in the capture phase on the wrapper.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !supported || failed) return;
    const onLost = () => {
      console.warn('[WebGLBoundary] WebGL context lost, showing 2D fallback.');
      fail();
    };
    el.addEventListener('webglcontextlost', onLost, true);
    return () => el.removeEventListener('webglcontextlost', onLost, true);
  }, [supported, failed, fail]);

  if (supported === null) return <div className={s.placeholder} data-testid="scene-placeholder" aria-hidden="true" />;
  if (!supported || failed) return <>{fallback}</>;

  return (
    <div ref={wrapRef} className={s.contents}>
      <SceneErrorBoundary fallback={fallback} onError={fail}>
        {children}
      </SceneErrorBoundary>
    </div>
  );
}
