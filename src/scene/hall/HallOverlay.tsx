'use client';
/**
 * DOM overlay of the hall: centred series block (mono overline, display title,
 * `ENTER THE COLLECTION →`), bottom-left counter of the facing painting, bottom-right prev/next
 * series buttons and hints, plus a visually hidden list of every painting for keyboard and
 * screen-reader users (focusing one looks closer at it). Only the controls take pointer events.
 */
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { SeriesWithWorks } from '@/lib/data/types';
import { ArrowLink, Counter, HintLabel, MonoText, RoundButton } from '@/components/ui/primitives';
import { sound } from '@/sound';
import s from './HallOverlay.module.css';

export interface HallOverlayWork {
  slug: string;
  title: string;
  author: string;
  seriesIndex: number;
}

export interface HallOverlayProps {
  series: SeriesWithWorks[];
  /** Index into `series` of the series facing the camera. */
  activeIndex: number;
  /** Index of the facing painting among all works (−1 = none). */
  facingIndex: number;
  works: HallOverlayWork[];
  focused: boolean;
  onPrev: () => void;
  onNext: () => void;
  /** A hidden painting link received keyboard focus. */
  onFocusWork?: (index: number) => void;
}

export function HallOverlay({ series, activeIndex, facingIndex, works, focused, onPrev, onNext, onFocusWork }: HallOverlayProps) {
  const active = series[activeIndex] ?? series[0];
  // Crossfade: keep the outgoing title for one fade (derived state, adjusted during render).
  const [shown, setShown] = useState({ current: activeIndex, previous: -1 });
  if (shown.current !== activeIndex) setShown({ current: activeIndex, previous: shown.current });
  const previous = shown.previous >= 0 && shown.previous !== activeIndex ? series[shown.previous] : undefined;

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    sound.play('text');
  }, [activeIndex]);

  const multi = series.length > 1;

  return (
    <div className={s.overlay} data-testid="hall-overlay">
      <div className={s.center}>
        {previous ? (
          <div
            key={`out-${previous.id}`}
            className={`${s.block} ${s.blockOut}`}
            aria-hidden="true"
            onAnimationEnd={() => setShown((st) => ({ ...st, previous: -1 }))}
          >
            <SeriesBlock series={previous} />
          </div>
        ) : null}
        {active ? (
          <div key={active.id} className={`${s.block} ${s.blockIn}`} aria-live="polite">
            <SeriesBlock series={active} live />
          </div>
        ) : null}
      </div>

      <div className={s.left}>
        {works.length ? <Counter current={Math.max(0, facingIndex) + 1} total={works.length} /> : null}
      </div>

      <div className={s.right}>
        <div className={s.buttons}>
          <RoundButton aria-label="Previous series" onClick={onPrev} disabled={!multi} className={s.control}>
            <span aria-hidden="true">←</span>
          </RoundButton>
          <RoundButton aria-label="Next series" onClick={onNext} disabled={!multi} className={s.control}>
            <span aria-hidden="true">→</span>
          </RoundButton>
        </div>
        <HintLabel className={s.hint}>SCROLL OR DRAG TO WALK ROUND</HintLabel>
        <HintLabel className={s.hint}>{focused ? 'CLICK AGAIN TO OPEN · ESC TO STEP BACK' : 'CLICK A PAINTING TO LOOK CLOSER'}</HintLabel>
      </div>

      <nav className={s.paintings} aria-label="Paintings in the hall">
        <ul>
          {works.map((w, i) => (
            <li key={w.slug}>
              <Link href={`/artwork/${w.slug}`} className={s.paintingLink} onFocus={() => onFocusWork?.(i)} onClick={() => sound.play('enter')}>
                {w.title} — {w.author}
                {series[w.seriesIndex] ? `, ${series[w.seriesIndex].title}` : ''}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function SeriesBlock({ series, live = false }: { series: SeriesWithWorks; live?: boolean }) {
  return (
    <>
      <MonoText as="p" className={s.overline}>
        {series.overline}
      </MonoText>
      <h2 className={s.title} data-testid={live ? 'hall-title' : undefined}>
        {series.title}
      </h2>
      {live ? (
        <ArrowLink href={`/series/${series.slug}`} className={`${s.enter} ${s.control}`}>
          ENTER THE COLLECTION →
        </ArrowLink>
      ) : (
        <span className={s.enterGhost}>ENTER THE COLLECTION →</span>
      )}
    </>
  );
}

export default HallOverlay;
