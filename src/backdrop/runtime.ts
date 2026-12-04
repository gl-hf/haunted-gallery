/**
 * Framework-free backdrop runtime: one WebGLRenderer + orthographic camera, a frame loop that drives the active
 * scene module, eased day/night, smoothed mouse parallax, AVIF/WebP texture loading, pause while hidden.
 * Used by the React `BackdropHost` (site) and by `scripts/backdrop-harness.mjs` (visual QA without Next).
 *
 * Performance: dpr capped at 1.5, no allocations per frame, `pause()` stops the rAF loop entirely.
 * Reduced motion: time is frozen, parallax is 0, and the loop renders only when something changes (night ease,
 * resize, scene swap), so the backdrop becomes a static picture.
 */
import { LoadingManager, OrthographicCamera, SRGBColorSpace, Scene, TextureLoader, WebGLRenderer, type Texture } from 'three';
import type { BackdropFrame, BackdropSceneInstance, BackdropSceneModule } from './contracts';

export interface RuntimeOptions {
  canvas: HTMLCanvasElement;
  /** initial 0 (day) or 1 (night) */
  night: number;
  reducedMotion: boolean;
  /** max device pixel ratio (default 1.5) */
  maxDpr?: number;
  /** called while textures load: begin() / end() pairs for the preloader */
  onLoadStart?: () => void;
  onLoadEnd?: () => void;
  /** per-frame hook (e.g. publish the audio source position); called after update, before render */
  onFrame?: (frame: BackdropFrame, scene: BackdropSceneInstance | null) => void;
  /** read every frame: panorama offset in turns (hall yaw) */
  getPan?: () => number;
}

export interface BackdropRuntime {
  setScene(module: BackdropSceneModule): Promise<void>;
  /** target 0 (day) … 1 (night); eased over NIGHT_EASE_S */
  setNight(target: number): void;
  setReducedMotion(v: boolean): void;
  setPointer(x: number, y: number): void;
  pause(): void;
  resume(): void;
  /** render one frame now (static mode) */
  renderOnce(): void;
  readonly frame: Readonly<BackdropFrame>;
  dispose(): void;
}

export const NIGHT_EASE_S = 2.5;
const PARALLAX_DAMP = 3.2; // 1/s
const MAX_DT = 1 / 20;

let avifSupport: Promise<boolean> | null = null;
/** Resolves once whether the browser decodes AVIF (cached). */
export function supportsAvif(): Promise<boolean> {
  if (avifSupport) return avifSupport;
  avifSupport = new Promise<boolean>((resolve) => {
    if (typeof Image === 'undefined') return resolve(false);
    const img = new Image();
    img.onload = () => resolve(img.width > 0);
    img.onerror = () => resolve(false);
    // 1×1 AVIF
    img.src =
      'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgANogQEAwgMg8f8D///8WfhwB8+ErK42A=';
  });
  return avifSupport;
}

const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

export function createBackdropRuntime(o: RuntimeOptions): BackdropRuntime {
  const renderer = new WebGLRenderer({ canvas: o.canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  const scene = new Scene();
  const camera = new OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.01, 100);
  camera.position.set(0, 0, 10);

  const manager = new LoadingManager();
  const loader = new TextureLoader(manager);

  const frame: BackdropFrame = {
    time: 0,
    dt: 0,
    night: o.night,
    pointer: { x: 0, y: 0 },
    parallax: { x: 0, y: 0 },
    pan: 0,
    width: 1,
    height: 1,
    aspect: 1,
    reducedMotion: o.reducedMotion,
  };

  let instance: BackdropSceneInstance | null = null;
  let swapToken = 0;
  let nightFrom = o.night;
  let nightTo = o.night;
  let nightT = 1; // 0..1 progress of the current ease
  let raf = 0;
  let running = false;
  let last = 0;
  let disposed = false;
  const targetPointer = { x: 0, y: 0 };

  const resize = () => {
    const w = Math.max(1, o.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, o.canvas.clientHeight || window.innerHeight);
    renderer.setPixelRatio(Math.min(o.maxDpr ?? 1.5, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.left = -aspect / 2;
    camera.right = aspect / 2;
    camera.top = 0.5;
    camera.bottom = -0.5;
    camera.updateProjectionMatrix();
    frame.width = w;
    frame.height = h;
    frame.aspect = aspect;
    instance?.resize(w, h, aspect);
  };

  const step = (dt: number) => {
    frame.dt = dt;
    if (!frame.reducedMotion) frame.time += dt;
    if (nightT < 1) {
      nightT = Math.min(1, nightT + dt / NIGHT_EASE_S);
      frame.night = nightFrom + (nightTo - nightFrom) * easeInOut(nightT);
    }
    if (frame.reducedMotion) {
      frame.parallax.x = 0;
      frame.parallax.y = 0;
    } else {
      const k = 1 - Math.exp(-PARALLAX_DAMP * dt);
      frame.parallax.x += (targetPointer.x - frame.parallax.x) * k;
      frame.parallax.y += (targetPointer.y - frame.parallax.y) * k;
    }
    frame.pointer.x = targetPointer.x;
    frame.pointer.y = targetPointer.y;
    frame.pan = o.getPan ? o.getPan() : 0;
    instance?.update(frame);
    o.onFrame?.(frame, instance);
    renderer.render(scene, camera);
  };

  const loop = (now: number) => {
    if (!running) return;
    const dt = last ? Math.min(MAX_DT, (now - last) / 1000) : 1 / 60;
    last = now;
    step(dt);
    // Reduced motion: keep ticking only while the day/night ease runs, then stop (static picture).
    if (frame.reducedMotion && nightT >= 1) {
      running = false;
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(loop);
  };

  const start = () => {
    if (running || disposed) return;
    running = true;
    last = 0;
    raf = requestAnimationFrame(loop);
  };

  const stop = () => {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const loadTexture = async (base: string): Promise<Texture> => {
    const ext = (await supportsAvif()) ? 'avif' : 'webp';
    o.onLoadStart?.();
    try {
      const tex = await loader.loadAsync(`${base}.${ext}`).catch(() => loader.loadAsync(`${base}.webp`));
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = 1;
      return tex;
    } finally {
      o.onLoadEnd?.();
    }
  };

  window.addEventListener('resize', resize);
  resize();

  return {
    frame,
    async setScene(module) {
      const token = ++swapToken;
      // The new scene builds into its own staging Scene; its children move into the live scene only once loaded,
      // so the old scene keeps rendering until the swap.
      const staging = new Scene();
      const next = await module.create({ renderer, scene: staging, camera, loadTexture }).catch((err: unknown) => {
        console.warn('[backdrop] scene failed to load', err);
        return null;
      });
      if (disposed || token !== swapToken) {
        next?.dispose();
        return;
      }
      instance?.dispose();
      scene.clear();
      instance = next;
      if (next) {
        if (staging.children.length) scene.add(...staging.children);
        scene.background = staging.background;
        scene.fog = staging.fog;
      }
      next?.resize(frame.width, frame.height, frame.aspect);
      start();
      renderOnceInternal();
    },
    setNight(target) {
      if (target === nightTo) return;
      nightFrom = frame.night;
      nightTo = target;
      nightT = 0;
      start();
    },
    setReducedMotion(v) {
      frame.reducedMotion = v;
      start();
    },
    setPointer(x, y) {
      targetPointer.x = x;
      targetPointer.y = y;
    },
    pause: stop,
    resume: start,
    renderOnce: () => renderOnceInternal(),
    dispose() {
      disposed = true;
      stop();
      window.removeEventListener('resize', resize);
      instance?.dispose();
      instance = null;
      scene.clear();
      renderer.dispose();
    },
  };

  function renderOnceInternal() {
    if (disposed) return;
    step(0);
  }
}
