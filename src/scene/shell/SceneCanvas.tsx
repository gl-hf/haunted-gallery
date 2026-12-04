'use client';
/**
 * <SceneCanvas> — the standard R3F canvas every scene uses. Load your experience module with
 * `next/dynamic(..., { ssr: false })` and wrap it in `<WebGLBoundary>`.
 *
 * ```tsx
 * <SceneCanvas fog={[6, 22]} bloom camera={{ position: [0, 1.6, 0], fov: 50 }}>
 *   <Hall />
 * </SceneCanvas>
 * ```
 *
 * What it does:
 *  - Full-viewport container (`position: fixed`, from `var(--header-h)` to the bottom),
 *    `data-testid="scene-root"`.
 *  - `dpr={[1, 1.5]}`, `gl={{ antialias, powerPreference: 'high-performance', alpha: false }}`,
 *    `flat` (no tone mapping, so token colours render as specified; override via `canvasProps`).
 *  - Background = `--bg`, fog = `--hall-fog` with `fog={[near, far]}`; both follow the theme.
 *  - Frame loop (`frameloop="auto"`, default): `'never'` while `document.hidden` or the canvas is
 *    off-screen; `'always'` while something holds `useAnimating()` / a reveal is running;
 *    otherwise `'demand'` — call `invalidate()` on input or from `useFrame` while settling.
 *    `frameloop="always"` keeps rendering continuously (still paused when hidden).
 *  - Pointer: window `pointermove` → `useSceneStore.setPointer(x, y)` normalised to [-1, 1]
 *    over the canvas rect (x right, y up), plus one `invalidate()`.
 *  - `<Suspense fallback={null}>` around children, `<AdaptiveDpr pixelated />`, `useSceneLoading()`.
 *  - `bloom`: one `Bloom` pass (luminanceThreshold 0.8, mipmapBlur), mounted only while a reveal
 *    runs (`useRevealTimeline`) and removed afterwards; never under reduced motion, when the
 *    adaptive dpr has dropped below 1, or after sustained low frame rates.
 *  - Mirrors `prefers-reduced-motion` into `useSceneStore.reducedMotion`.
 *
 * Also exports `useIsHaunted()`.
 */
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Canvas, useFrame, useThree, type CanvasProps, type RootState } from '@react-three/fiber';
import { AdaptiveDpr } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import { Fog } from 'three';
import { useReducedMotion } from '@/lib/motion';
import { useSceneStore } from '@/stores/scene';
import { useFrameloopStore, resolveFrameloop } from './frameloop';
import { assignProps } from './mutate';
import { useSceneColors } from './sceneColors';
import { useSceneLoading } from './useSceneLoading';
import s from './shell.module.css';

export { useIsHaunted } from './sceneColors';

export interface SceneCanvasProps {
  children: ReactNode;
  /** Linear fog `[near, far]` in world units, coloured `--hall-fog`. Omit for no fog. */
  fog?: [near: number, far: number];
  /** Bloom during reveals (see file docs). */
  bloom?: boolean;
  camera?: CanvasProps['camera'];
  /** 'auto' (default) = demand-driven, 'always' = continuous rendering. */
  frameloop?: 'auto' | 'always';
  className?: string;
  /** Accessible name for the canvas region. */
  label?: string;
  /**
   * Transparent canvas (gl alpha, no scene.background) so the page backdrop (`BackdropHost`) shows through
   * where nothing is drawn. Fog still applies to geometry.
   */
  transparent?: boolean;
  /** Escape hatch for any other R3F Canvas prop (onPointerMissed, shadows, flat, ...). */
  canvasProps?: Omit<CanvasProps, 'children' | 'dpr' | 'gl' | 'frameloop' | 'camera'>;
}

function subscribeVisibility(cb: () => void) {
  document.addEventListener('visibilitychange', cb);
  return () => document.removeEventListener('visibilitychange', cb);
}
const getHidden = () => document.hidden;
const getHiddenServer = () => false;

const GL_OPAQUE = { antialias: true, powerPreference: 'high-performance', alpha: false } as const;
const GL_TRANSPARENT = { antialias: true, powerPreference: 'high-performance', alpha: true, premultipliedAlpha: true } as const;

export function SceneCanvas({ children, fog, bloom = false, camera, frameloop = 'auto', className, label, transparent = false, canvasProps }: SceneCanvasProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const invalidateRef = useRef<RootState['invalidate'] | null>(null);
  const hidden = useSyncExternalStore(subscribeVisibility, getHidden, getHiddenServer);
  const [onScreen, setOnScreen] = useState(true);
  const animating = useFrameloopStore((st) => st.animating);
  const reduced = useReducedMotion();
  const setReducedMotion = useSceneStore((st) => st.setReducedMotion);

  useEffect(() => setReducedMotion(reduced), [reduced, setReducedMotion]);

  // Pause when scrolled/covered off-screen.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([entry]) => setOnScreen(entry?.isIntersecting ?? true));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Pointer → scene store (window-level so DOM overlays above the canvas do not block it).
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const el = rootRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = -(((e.clientY - r.top) / r.height) * 2 - 1);
      useSceneStore.getState().setPointer(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)));
      invalidateRef.current?.();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  const resolved = resolveFrameloop({ mode: frameloop, hidden, visible: onScreen, animating });

  const userOnCreated = canvasProps?.onCreated;
  const onCreated = useCallback(
    (state: RootState) => {
      invalidateRef.current = state.invalidate;
      userOnCreated?.(state);
    },
    [userOnCreated],
  );

  return (
    <div ref={rootRef} className={[s.sceneRoot, transparent ? s.transparent : '', className].filter(Boolean).join(' ')} data-testid="scene-root" data-frameloop={resolved} role={label ? 'img' : undefined} aria-label={label}>
      <Canvas
        flat
        {...canvasProps}
        dpr={[1, 1.5]}
        gl={transparent ? GL_TRANSPARENT : GL_OPAQUE}
        frameloop={resolved}
        camera={camera}
        onCreated={onCreated}
      >
        <SceneEnvironment fog={fog} frameloop={resolved} transparent={transparent} />
        <AdaptiveDpr pixelated />
        <Suspense fallback={null}>{children}</Suspense>
        {bloom && !reduced ? <RevealBloom /> : null}
      </Canvas>
    </div>
  );
}

/** Background, fog, loading report, and a render kick whenever the loop mode changes. */
function SceneEnvironment({ fog, frameloop, transparent }: { fog?: [number, number]; frameloop: string; transparent: boolean }) {
  const gl = useThree((st) => st.gl);
  const scene = useThree((st) => st.scene);
  const invalidate = useThree((st) => st.invalidate);
  const colors = useSceneColors();
  const near = fog?.[0];
  const far = fog?.[1];
  useSceneLoading();

  useLayoutEffect(() => {
    if (transparent) gl.setClearColor(0x000000, 0); // token-guard-ignore (fully transparent clear, not a theme colour)
    assignProps(scene, {
      background: transparent ? null : colors.bg,
      fog: near !== undefined && far !== undefined ? new Fog(colors.hallFog, near, far) : null,
    });
    invalidate();
    return () => {
      assignProps(scene, { background: null, fog: null });
    };
  }, [scene, gl, colors, near, far, invalidate, transparent]);

  useEffect(() => {
    invalidate();
  }, [frameloop, invalidate]);

  return null;
}

const LOW_FPS_FRAME_S = 1 / 40;
const LOW_FPS_WINDOW = 90;

/** Bloom while a reveal runs; latches off for the session on weak hardware. */
function RevealBloom() {
  const revealing = useFrameloopStore((st) => st.revealing > 0);
  const dpr = useThree((st) => st.viewport.dpr);
  const [weak, setWeak] = useState(false);
  const stats = useRef({ frames: 0, total: 0, flagged: false });

  useFrame((_, delta) => {
    const st = stats.current;
    if (st.flagged || !revealing) return;
    st.frames += 1;
    st.total += Math.min(delta, 0.25);
    if (st.frames >= LOW_FPS_WINDOW) {
      if (st.total / st.frames > LOW_FPS_FRAME_S) {
        st.flagged = true;
        // Deferred: never set state synchronously inside the frame loop.
        queueMicrotask(() => setWeak(true));
      }
      st.frames = 0;
      st.total = 0;
    }
  });

  if (!revealing || weak || dpr < 1) return null;
  return (
    <EffectComposer multisampling={4}>
      <Bloom luminanceThreshold={0.8} luminanceSmoothing={0.2} mipmapBlur intensity={0.9} />
    </EffectComposer>
  );
}

export default SceneCanvas;
