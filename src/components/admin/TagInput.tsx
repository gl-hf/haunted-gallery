'use client';
import { useState, type KeyboardEvent } from 'react';
import { parseTags } from '@/lib/data/schemas';
import type { FieldControlProps } from './Field';
import s from './admin.module.css';

/** Adds the comma-separated `text` to `tags` with `parseTags` rules; returns null when the result breaks a limit. */
export function mergeTags(tags: string[], text: string): string[] | null {
  try {
    return parseTags([...tags, text].join(','));
  } catch {
    return null;
  }
}

/**
 * Comma input rendered as removable pills. Submits a hidden `name` field with the tags joined by commas
 * (the server parses it again), including a half-typed tag.
 */
export function TagInput({ control, defaultTags = [] }: { control: FieldControlProps; defaultTags?: string[] }) {
  const [tags, setTags] = useState<string[]>(defaultTags);
  const [draft, setDraft] = useState('');
  const [limitHit, setLimitHit] = useState(false);

  function commit(text: string): boolean {
    if (!text.trim()) {
      setDraft('');
      return true;
    }
    const merged = mergeTags(tags, text);
    if (merged) {
      setTags(merged);
      setDraft('');
      setLimitHit(false);
      return true;
    }
    setLimitHit(true);
    return false;
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      commit(draft);
    } else if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
      setTags(tags.slice(0, -1));
    }
  }

  const submitted = [...tags, draft.trim()].filter(Boolean).join(', ');
  const { name, ...a11y } = control;

  return (
    <div>
      <div className={s.tags}>
        <ul className={s.tags} aria-label="Tags">
          {tags.map((tag) => (
            <li key={tag} className={s.tag}>
              {tag}
              <button
                type="button"
                className={s.tagRemove}
                aria-label={`Remove tag ${tag}`}
                onClick={() => setTags(tags.filter((t) => t !== tag))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <input
          {...a11y}
          className={s.tagInput}
          value={draft}
          placeholder={tags.length ? 'Add a tag' : 'spooky, kiro, portrait'}
          autoComplete="off"
          onChange={(e) => {
            const v = e.target.value;
            // Pasted "a, b, c": commit everything before the last comma.
            if (v.includes(',')) {
              const cut = v.lastIndexOf(',');
              setDraft(commit(v.slice(0, cut)) ? v.slice(cut + 1).trimStart() : v);
            } else {
              setDraft(v);
            }
          }}
          onKeyDown={onKeyDown}
          onBlur={() => commit(draft)}
        />
      </div>
      <input type="hidden" name={name} value={submitted} />
      {limitHit ? <p className={s.error}>Up to 12 tags, 32 characters each</p> : null}
    </div>
  );
}
