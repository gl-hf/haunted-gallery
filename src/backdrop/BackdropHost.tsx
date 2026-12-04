'use client';
/**
 * <BackdropHost>: one fixed full-viewport canvas behind the immersive pages (z-index 0, below the scene stage).
 * Active only while `useBackdropStore.visible` (the hall and the clothesline set it). The three.js runtime is
 * imported lazily on first visibility. Without WebGL, or when the runtime throws, a static CSS gradient
 * (`--scene-sky-top` / `--scene-sky-bottom`) is shown instead.
 */
import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/motion';
import { sound } from '@/sound';
import { backdropLive, useBackdropStore } from '@/stores/backdrop';
import { useThemeStore } from '@/stores/theme';
import type { BackdropRuntime } from './runtime';
import { loadSceneModule } from './registry';
import s from './BackdropHost.module.css';

const SOURCE_INTERVAL_MS = 100; // 10 Hz
const PAN_EPSILON = 0.002; // turns; re-render the still picture when pan moves more than this
const STILL_INTERVAL_MS = 120;

export function BackdropHost() {
  const visible = useBackdropStore((st) => st.visible);
  const scene = useBackdropStore((st) => st.scene);
  const theme = useThemeStore((st) => st.theme);
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<BackdropRuntime | null>(null);
  // Latches true the first time a page shows the backdrop (derived during render, no effect needed).
  const [everVisible, setEverVisible] = useState(false);
  if (visible && !everVisible) setEverVisible(true);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const night = theme === 'haunted' ? 1 : 0;
  const nightRef = useRef(night);
  const reducedRef = useRef(reduced);
  const visibleRef = useRef(visible);
  useEffect(() => {
    nightRef.current = night;
    reducedRef.current = reduced;
    visibleRef.current = visible;
  }, [night, reduced, visible]);

  // Hydrate the scene choice once (the boot script already set data-scene).
  useEffect(() => {
    useBackdropStore.getState().hydrate();
  }, []);

  // Create the runtime lazily on first visibility.
  useEffect(() => {
    if (!everVisible || failed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let lastSource = 0;
    import('./runtime')
      .then(({ createBackdropRuntime }) => {
        if (cancelled) return;
        const rt = createBackdropRuntime({
          canvas,
          night: nightRef.current,
          reducedMotion: reducedRef.current,
          getPan: () => backdropLive.pan,
          onFrame: (frame, instance) => {
            const now = performance.now();
            if (now - lastSource < SOURCE_INTERVAL_MS) return;
            lastSource = now;
            backdropLive.source = instance?.audioSource?.(frame) ?? null;
            sound.setSceneSource(backdropLive.source);
          },
        });
        runtimeRef.current = rt;
        setReady(true);
      })
      .catch((err: unknown) => {
        console.warn('[backdrop] WebGL backdrop unavailable', err);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      runtimeRef.current?.dispose();
      runtimeRef.current = null;
      setReady(false);
    };
  }, [everVisible, failed]);

  // Scene choice → load module → swap.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    loadSceneModule(scene)
      .then(async (mod) => {
        if (cancelled) return;
        await runtimeRef.current?.setScene(mod);
        // setScene restarts the loop; keep it paused while no immersive page shows the backdrop.
        if (!visibleRef.current || document.hidden) runtimeRef.current?.pause();
      })
      .catch((err: unknown) => {
        console.warn('[backdrop] scene module failed', err);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, scene]);

  useEffect(() => {
    if (ready) runtimeRef.current?.setNight(night);
  }, [ready, night]);

  useEffect(() => {
    if (ready) runtimeRef.current?.setReducedMotion(reduced);
  }, [ready, reduced]);

  // Pause while hidden (tab or page without a backdrop).
  useEffect(() => {
    if (!ready) return;
    const apply = () => {
      const rt = runtimeRef.current;
      if (!rt) return;
      if (document.hidden || !visible) rt.pause();
      else rt.resume();
    };
    apply();
    document.addEventListener('visibilitychange', apply);
    return () => document.removeEventListener('visibilitychange', apply);
  }, [ready, visible]);

  // Pointer → parallax.
  useEffect(() => {
    if (!ready || !visible) return;
    const onMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const x = Math.max(-1, Math.min(1, (e.clientX / w) * 2 - 1));
      const y = Math.max(-1, Math.min(1, -((e.clientY / h) * 2 - 1)));
      runtimeRef.current?.setPointer(x, y);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [ready, visible]);

  // Reduced motion: the runtime loop stops on a still; re-render it when the hall pan moves noticeably.
  useEffect(() => {
    if (!ready || !visible || !reduced) return;
    let lastPan = backdropLive.pan;
    const id = window.setInterval(() => {
      const p = backdropLive.pan;
      let d = Math.abs(p - lastPan);
      if (d > 0.5) d = 1 - d;
      if (d > PAN_EPSILON && !document.hidden) {
        lastPan = p;
        runtimeRef.current?.renderOnce();
      }
    }, STILL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [ready, visible, reduced]);

  // Scene soundscape follows the visible backdrop; leaving the immersive pages silences it.
  useEffect(() => {
    sound.setScene(visible ? scene : null);
    if (visible) return;
    backdropLive.source = null;
    sound.setSceneSource(null);
  }, [visible, scene]);

  return (
    <div className={s.host} data-visible={visible || undefined} data-testid="backdrop-host" aria-hidden="true">
      <div className={s.fallback} />
      {everVisible && !failed ? <canvas ref={canvasRef} className={s.canvas} /> : null}
    </div>
  );
}

export default BackdropHost;
