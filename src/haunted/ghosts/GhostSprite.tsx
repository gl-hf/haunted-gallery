'use client';
import type { Ref } from 'react';
import { GHOST_BODY_PATH, GHOST_EYES, GHOST_SHINE_PATH, GHOST_VIEWBOX } from './ghostShape';
import s from '../haunted.module.css';

/**
 * Original Kiro-like ghost. `eyesRef` lets a frame loop shift the eyes towards the cursor
 * (`transform` in viewBox units) without re-rendering.
 */
export function GhostSprite({ size = 72, eyesRef, className }: { size?: number; eyesRef?: Ref<SVGGElement>; className?: string }) {
  return (
    <svg
      className={[s.ghostSvg, className].filter(Boolean).join(' ')}
      viewBox={`0 0 ${GHOST_VIEWBOX.w} ${GHOST_VIEWBOX.h}`}
      width={size}
      height={(size * GHOST_VIEWBOX.h) / GHOST_VIEWBOX.w}
      aria-hidden="true"
      focusable="false"
    >
      <path d={GHOST_BODY_PATH} className={s.ghostBody} />
      <path d={GHOST_SHINE_PATH} className={s.ghostShine} />
      <g ref={eyesRef}>
        {GHOST_EYES.map((e) => (
          <ellipse key={e.cx} cx={e.cx} cy={e.cy} rx={e.rx} ry={e.ry} className={s.ghostEye} />
        ))}
      </g>
    </svg>
  );
}
