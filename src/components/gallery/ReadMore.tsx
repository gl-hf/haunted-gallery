'use client';
import { useId, useState } from 'react';
import { sound } from '@/sound';
import s from './ReadMore.module.css';

/** Cut `text` at the last word boundary before `limit` characters (flattening paragraphs). */
export function truncateAtWord(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= limit) return flat;
  const slice = flat.slice(0, limit);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > limit * 0.6 ? slice.slice(0, lastSpace) : slice;
  return cut.replace(/[\s,.;:!?—-]+$/u, '');
}

/**
 * Serif description clamped to ~5 lines with an inline italic "Read more +".
 * Truncation is by characters so server and client render the same text.
 */
export function ReadMore({ text, limit = 240, className }: { text: string; limit?: number; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const flatLength = text.replace(/\s+/g, ' ').trim().length;
  const needsToggle = flatLength > limit;

  const toggle = needsToggle ? (
    <button
      type="button"
      className={s.toggle}
      aria-expanded={expanded}
      aria-controls={id}
      onMouseEnter={() => sound.play('ui-short')}
      onClick={() => {
        sound.play(expanded ? 'ui-short' : 'text');
        setExpanded((v) => !v);
      }}
    >
      {expanded ? 'Read less −' : 'Read more +'}
    </button>
  ) : null;

  return (
    <div id={id} className={[s.root, className].filter(Boolean).join(' ')} data-expanded={expanded || undefined}>
      {!needsToggle || expanded ? (
        paragraphs.map((p, i) => (
          <p key={i} className={s.p}>
            {p}
            {i === paragraphs.length - 1 && toggle ? <> {toggle}</> : null}
          </p>
        ))
      ) : (
        <p className={s.p}>
          {truncateAtWord(text, limit)}
          <span aria-hidden="true">…… </span>
          {toggle}
        </p>
      )}
    </div>
  );
}
