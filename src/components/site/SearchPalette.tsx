'use client';
import { Command } from 'cmdk';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SearchEntry } from '@/lib/data/types';
import { filterSearch } from '@/lib/data/search';
import { sound } from '@/sound';
import { SearchIcon } from './icons';
import { OPEN_SEARCH_EVENT, useSearchStore } from './searchStore';
import s from './SearchPalette.module.css';

const GROUPS: { kind: SearchEntry['kind']; heading: string }[] = [
  { kind: 'series', heading: 'Series' },
  { kind: 'artwork', heading: 'Artworks' },
  { kind: 'artist', heading: 'Artists' },
];

const itemValue = (e: SearchEntry) => `${e.kind}:${e.href}`;

/** Results grouped in display order (Series, Artworks, Artists). */
export function groupEntries(entries: SearchEntry[]) {
  return GROUPS.map((g) => ({ ...g, items: entries.filter((e) => e.kind === g.kind) })).filter((g) => g.items.length > 0);
}

function firstValue(entries: SearchEntry[]): string {
  const first = groupEntries(entries)[0]?.items[0];
  return first ? itemValue(first) : '';
}

type LoadState = 'idle' | 'loading' | 'ready' | 'error';

/** Ctrl/⌘ K command palette over series, artworks and artists (index from /api/search-index). */
export function SearchPalette() {
  const router = useRouter();
  const open = useSearchStore((st) => st.open);
  const setOpen = useSearchStore((st) => st.setOpen);
  const [entries, setEntries] = useState<SearchEntry[]>([]);
  const [load, setLoad] = useState<LoadState>('idle');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const requested = useRef(false);

  const queryRef = useRef('');
  const results = useMemo(() => filterSearch(entries, query), [entries, query]);
  const groups = useMemo(() => groupEntries(results), [results]);

  // Global shortcut + custom event from other modules.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey) && !e.altKey) {
        e.preventDefault();
        useSearchStore.getState().toggle();
      }
    };
    const onOpen = () => useSearchStore.getState().setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_SEARCH_EVENT, onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(OPEN_SEARCH_EVENT, onOpen);
    };
  }, []);

  // Fetch the index once, the first time the palette opens (retry on the next open after an error).
  useEffect(() => {
    const ensureIndex = () => {
      if (requested.current) return;
      requested.current = true;
      setLoad('loading');
      fetch('/api/search-index')
        .then((r) => {
          if (!r.ok) throw new Error(`search index ${r.status}`);
          return r.json() as Promise<SearchEntry[]>;
        })
        .then((data) => {
          setEntries(data);
          setLoad('ready');
          // The visitor may have typed while the index was loading.
          setSelected(firstValue(filterSearch(data, queryRef.current)));
        })
        .catch((err: unknown) => {
          console.error(err);
          requested.current = false;
          setLoad('error');
        });
    };
    return useSearchStore.subscribe((st, prev) => {
      if (st.open && !prev.open) {
        sound.play('ui-long');
        ensureIndex();
      }
    });
  }, []);

  const reset = () => {
    setQuery('');
    queryRef.current = '';
    setSelected(firstValue(entries));
  };

  const onQuery = (q: string) => {
    setQuery(q);
    queryRef.current = q;
    setSelected(firstValue(filterSearch(entries, q)));
    if (q) sound.play('text', { intensity: 0.3 });
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      sound.play('leave');
      reset();
    }
  };

  const go = (href: string) => {
    sound.play('enter');
    setOpen(false);
    reset();
    router.push(href);
  };

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Search the gallery"
      shouldFilter={false}
      loop
      value={selected}
      onValueChange={setSelected}
      overlayClassName={s.overlay}
      contentClassName={s.content}
      className={s.command}
    >
      <div className={s.inputRow}>
        <SearchIcon size={16} className={s.inputIcon} />
        <Command.Input
          value={query}
          onValueChange={onQuery}
          placeholder="Search series, artworks, artists…"
          className={s.input}
          data-testid="search-input"
        />
        <kbd className={s.esc}>Esc</kbd>
      </div>
      <Command.List className={s.list} data-testid="search-results">
        {load === 'loading' ? <Command.Loading className={s.state}>Summoning the index…</Command.Loading> : null}
        {load === 'error' ? <div className={s.state}>The index did not answer. Close and try again.</div> : null}
        {load === 'ready' ? <Command.Empty className={s.state}>Nothing here. Not even a ghost.</Command.Empty> : null}
        {groups.map((g) => (
          <Command.Group key={g.kind} heading={g.heading} className={s.group}>
            {g.items.map((e) => (
              <Command.Item key={itemValue(e)} value={itemValue(e)} onSelect={() => go(e.href)} className={s.item}>
                <span className={s.itemTitle}>{e.title}</span>
                <span className={s.itemSubtitle}>{e.subtitle}</span>
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      <div className={s.footer} aria-hidden="true">
        <span>↑↓ to move</span>
        <span>↵ to open</span>
      </div>
    </Command.Dialog>
  );
}
