'use client';
/**
 * DOM overlay of the clothesline (spec immersive-scene §8): bottom-left title, caption and SWAY slider;
 * bottom-right counter of the centred print and the drag hint; a visually hidden list of links to every
 * work (keyboard / screen readers; focusing one runs the line to that print).
 * Sits inside the scene stage; leaves the top-right GALLERY/LIST toggle alone.
 */
import Link from 'next/link';
import { useEffect, useId, type CSSProperties } from 'react';
import { Counter, HintLabel } from '@/components/ui/primitives';
import { worksCaption } from '@/components/gallery/format';
import type { Artwork } from '@/lib/data/types';
import { useReducedMotion } from '@/lib/motion';
import { sound } from '@/sound';
import { useSceneStore } from '@/stores/scene';
import { useLineStore } from './lineStore';
import s from './ClotheslineOverlay.module.css';

export interface ClotheslineOverlayProps {
  title: string;
  works: Artwork[];
}

export function ClotheslineOverlay({ title, works }: ClotheslineOverlayProps) {
  const total = works.length;
  const index = useLineStore((st) => st.index);
  const current = total ? Math.min(total, Math.max(1, index + 1)) : 0;
  const entered = useSceneStore((st) => st.phase === 'entered');

  return (
    <div className={s.overlay} data-testid="clothesline-overlay" data-entered={entered ? '' : undefined}>
      <div className={s.left}>
        <p className={s.title} aria-hidden="true">
          {title}
        </p>
        <p className={s.caption}>{worksCaption(total)}</p>
        <SwaySlider />
      </div>
      <div className={s.right}>
        <span data-testid="clothesline-counter" data-current={current}>
          <Counter current={current} total={total} />
        </span>
        <HintLabel className={s.hint}>DRAG TO RUN THE LINE</HintLabel>
      </div>
      <WorkLinks works={works} />
    </div>
  );
}

function SwaySlider() {
  const id = useId();
  const reduced = useReducedMotion();
  const sway = useLineStore((st) => st.sway);
  const setSway = useLineStore((st) => st.setSway);
  const hydrateSway = useLineStore((st) => st.hydrateSway);

  useEffect(() => hydrateSway(), [hydrateSway]);

  const shown = reduced ? 0 : sway;
  return (
    <div className={[s.sway, reduced ? s.swayDisabled : ''].filter(Boolean).join(' ')} style={{ '--sway': shown } as CSSProperties}>
      <span className={s.track}>
        <span className={s.thumb} aria-hidden="true" />
        <input
          id={id}
          className={s.input}
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={shown}
          disabled={reduced}
          aria-label="Sway"
          aria-valuetext={`${Math.round(shown * 100)}%`}
          title={reduced ? 'Sway is off while reduced motion is on' : undefined}
          onChange={(e) => setSway(Number(e.currentTarget.value))}
          onPointerUp={() => sound.play('ui-short')}
        />
      </span>
      <label htmlFor={id} className={s.swayLabel}>
        SWAY
      </label>
    </div>
  );
}

function WorkLinks({ works }: { works: Artwork[] }) {
  const requestIndex = useLineStore((st) => st.requestIndex);
  if (!works.length) return null;
  return (
    <nav aria-label="Works on the line" className={s.links}>
      <ol className={s.linkList}>
        {works.map((w, i) => (
          <li key={w.id}>
            <Link href={`/artwork/${w.slug}`} className={s.link} onFocus={() => requestIndex(i)} onClick={() => sound.play('enter')}>
              {`${w.title} — ${w.author}, ${w.year}`}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export default ClotheslineOverlay;
