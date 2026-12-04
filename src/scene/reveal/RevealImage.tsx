'use client';
/**
 * <RevealImage src alt width height className? priority?> — DOM version of the reveal for
 * the artwork page (`data-testid="reveal-image"`).
 *
 * Once the image has loaded (or after a 2.5 s safety timeout) a ~1.6 s sequence plays:
 *   0.00–0.55 s  hairline outline rectangle drawn (SVG stroke-dasharray) in `--reveal-line`
 *   0.00–0.60 s  faint UV-grid wireframe overlay swept in top-down (clip-path mask)
 *   0.65–1.05 s  white emissive flash
 *   0.80–1.40 s  the image fades in solid; outline + grid fade out by 1.6 s
 * Reduced motion: a plain 300 ms crossfade. After the sequence `data-state="done"` and the image
 * is fully opaque without animations. A CSS failsafe makes the image visible after 4 s even if
 * JavaScript never runs.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useReducedMotion } from '@/lib/motion';
import s from './RevealImage.module.css';

export const REVEAL_IMAGE_MS = 1600;
export const REVEAL_IMAGE_REDUCED_MS = 300;
const LOAD_TIMEOUT_MS = 2500;

type State = 'pending' | 'playing' | 'done';

export function RevealImage({
  src,
  alt,
  width,
  height,
  className,
  priority,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  className?: string;
  priority?: boolean;
}) {
  const reduced = useReducedMotion();
  const imgRef = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<State>('pending');
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [timedOutSrc, setTimedOutSrc] = useState<string | null>(null);

  // Restart for a new image.
  const [prevSrc, setPrevSrc] = useState(src);
  if (prevSrc !== src) {
    setPrevSrc(src);
    setState('pending');
  }

  // Cached images may finish before hydration attaches onLoad.
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) setLoadedSrc(src);
    const id = window.setTimeout(() => setTimedOutSrc(src), LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [src]);

  const ready = loadedSrc === src || timedOutSrc === src;

  useEffect(() => {
    if (!ready || state !== 'pending') return;
    const raf = window.requestAnimationFrame(() => setState('playing'));
    return () => window.cancelAnimationFrame(raf);
  }, [ready, state]);

  useEffect(() => {
    if (state !== 'playing') return;
    const id = window.setTimeout(() => setState('done'), reduced ? REVEAL_IMAGE_REDUCED_MS : REVEAL_IMAGE_MS);
    return () => window.clearTimeout(id);
  }, [state, reduced]);

  const style = { '--reveal-aspect': `${width} / ${height}` } as CSSProperties;

  return (
    <div
      className={[s.root, reduced ? s.reduced : '', className].filter(Boolean).join(' ')}
      style={style}
      data-testid="reveal-image"
      data-state={state}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- local WebP, size known; the reveal needs the raw element */}
      <img
        ref={imgRef}
        className={s.img}
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        onLoad={() => setLoadedSrc(src)}
        onError={() => setLoadedSrc(src)}
      />
      {state === 'done' || reduced ? null : (
        <>
          <span className={s.grid} aria-hidden="true" />
          <svg className={s.outline} aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 100">
            <rect x="0.5" y="0.5" width="99" height="99" pathLength={1} vectorEffect="non-scaling-stroke" />
          </svg>
          <span className={s.flash} aria-hidden="true" />
        </>
      )}
    </div>
  );
}
