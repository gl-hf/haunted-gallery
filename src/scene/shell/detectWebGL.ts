/**
 * WebGL capability detection (client-only, cached).
 *
 * ```ts
 * import { detectWebGL } from '@/scene/shell/detectWebGL';
 * if (detectWebGL()) { ...render 3D... }
 * ```
 *
 * - Tries `webgl2`, then `webgl` / `experimental-webgl` on a throwaway canvas and releases the
 *   context immediately (`WEBGL_lose_context`) so it does not count against the browser's context limit.
 * - `?webgl=0` in the URL forces the 2D fallback (used by e2e tests and for manual QA).
 * - Returns `false` on the server. The first client result is cached for the page lifetime;
 *   `resetWebGLCache()` exists for tests.
 *
 * Prefer `<WebGLBoundary>` over calling this directly: it also handles runtime failures and
 * stores the result in `useSceneStore.webgl`.
 */

let cached: boolean | undefined;

/** true when the URL asks for the 2D fallback (`?webgl=0`). */
export function isWebGLForcedOff(search: string = typeof window === 'undefined' ? '' : window.location.search): boolean {
  return new URLSearchParams(search).get('webgl') === '0';
}

function probe(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ??
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function detectWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (cached === undefined) cached = !isWebGLForcedOff() && probe();
  return cached;
}

/** Test helper: forget the cached result. */
export function resetWebGLCache(): void {
  cached = undefined;
}
