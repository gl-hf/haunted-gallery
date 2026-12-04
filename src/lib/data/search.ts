/** Search index for the Ctrl/⌘ K palette: built on the server, filtered on the client. Pure functions only. */
import type { Artist, SearchEntry, SeriesWithWorks } from './types';

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Series, artworks and artists as search entries. Secret works are never in `series[].works`, so never indexed. */
export function buildSearchIndex(series: readonly SeriesWithWorks[], artists: readonly Artist[]): SearchEntry[] {
  const entries: SearchEntry[] = [];
  for (const s of series) {
    entries.push({
      kind: 'series',
      title: s.title,
      subtitle: `${s.overline || String(s.year)} · ${plural(s.works.length, 'work')}`,
      href: `/series/${s.slug}`,
      keywords: [s.slug, String(s.year), ...new Set(s.works.map((w) => w.author))],
    });
  }
  for (const s of series) {
    for (const w of s.works) {
      entries.push({
        kind: 'artwork',
        title: w.title,
        subtitle: `${w.author} — ${s.title}`,
        href: `/artwork/${w.slug}`,
        keywords: [...w.tags, String(w.year), w.slug],
      });
    }
  }
  for (const a of artists) {
    entries.push({
      kind: 'artist',
      title: a.name,
      subtitle: `Artist · ${plural(a.works.length, 'work')}`,
      href: `/artists#${a.slug}`,
      keywords: a.works.map((w) => w.artwork.title),
    });
  }
  return entries;
}

export function normalizeQuery(query: string): string {
  return query.trim().toLowerCase();
}

/**
 * 0: title starts with the query, 1: a word in the title starts with it, 2: title contains it,
 * 3: subtitle or keyword contains it, -1: no match.
 */
export function matchRank(entry: SearchEntry, q: string): number {
  const title = entry.title.toLowerCase();
  if (title.startsWith(q)) return 0;
  if (title.split(/[\s\-—:·,.]+/).some((word) => word.startsWith(q))) return 1;
  if (title.includes(q)) return 2;
  if (entry.subtitle.toLowerCase().includes(q) || entry.keywords.some((k) => k.toLowerCase().includes(q))) return 3;
  return -1;
}

/** Case-insensitive filter over title/subtitle/keywords, best matches first, stable within a rank. Empty query returns everything. */
export function filterSearch(entries: readonly SearchEntry[], query: string, limit = Infinity): SearchEntry[] {
  const q = normalizeQuery(query);
  if (!q) return entries.slice(0, limit);
  return entries
    .map((entry, index) => ({ entry, index, rank: matchRank(entry, q) }))
    .filter((m) => m.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((m) => m.entry);
}
