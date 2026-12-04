// @vitest-environment node
import { existsSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import seed from '@seed/seed.json';
import { seedSchema, slugify } from './schemas';
import { assembleSeries, createMemoryRepository, createStaticRepository, groupArtists, loadSeed } from './static';

const SERIES_SLUGS = ['kiro-2025-first-haunting', 'kiroween-2025-night-of-specs', 'kiro-2026-crew-of-spirits'];
const SECRET = 'the-last-spirit';
const publicPath = (url: string) => path.resolve(process.cwd(), 'public', url.replace(/^\//, ''));

describe('seed/seed.json', () => {
  const data = seedSchema.parse(seed);

  it('passes seedSchema', () => {
    expect(seedSchema.safeParse(seed).success).toBe(true);
  });

  it('has unique ids and slugs, and every artwork points at a series', () => {
    const ids = [...data.series.map((s) => s.id), ...data.artworks.map((a) => a.id)];
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(data.artworks.map((a) => a.slug)).size).toBe(data.artworks.length);
    const seriesIds = new Set(data.series.map((s) => s.id));
    for (const a of data.artworks) expect(seriesIds.has(a.seriesId)).toBe(true);
  });

  it('follows the brief conventions', () => {
    expect(data.series.map((s) => s.slug)).toEqual(SERIES_SLUGS);
    for (const a of data.artworks) {
      expect(a.imageUrl).toBe(`/seed/${a.slug}.webp`);
      expect(a.thumbUrl).toBe(`/seed/${a.slug}-thumb.webp`);
      expect(a.blinkUrl).toBe(`/seed/${a.slug}-blink.webp`);
      expect([1280 / 1600, 1600 / 1200]).toContain(a.width / a.height);
      expect(a.tags.length).toBeGreaterThanOrEqual(2);
      expect(a.tags.length).toBeLessThanOrEqual(4);
    }
    const secret = data.artworks.filter((a) => a.isSecret);
    expect(secret.map((a) => a.slug)).toEqual([SECRET]);
    expect(data.series.find((s) => s.id === secret[0].seriesId)?.slug).toBe('kiro-2026-crew-of-spirits');
  });

  it('series descriptions are long enough to need "Read more"', () => {
    for (const s of data.series) {
      expect(s.description.split('\n\n').length).toBeGreaterThanOrEqual(2);
      expect(s.description.length).toBeGreaterThan(500);
    }
  });

  it('every referenced image exists in public/seed', () => {
    for (const a of data.artworks) {
      for (const url of [a.imageUrl, a.thumbUrl, a.blinkUrl]) {
        expect(url && existsSync(publicPath(url)), url ?? 'null').toBe(true);
      }
    }
    expect(existsSync(publicPath('/seed/ghost.svg'))).toBe(true);
  });

  it('width/height match the detail image, thumbs and blinks are 512px on the long edge', async () => {
    for (const a of data.artworks) {
      const detail = await sharp(publicPath(a.imageUrl)).metadata();
      expect([detail.width, detail.height], a.slug).toEqual([a.width, a.height]);
      expect(Math.max(a.width, a.height)).toBe(1600);
      for (const url of [a.thumbUrl, a.blinkUrl!]) {
        const meta = await sharp(publicPath(url)).metadata();
        expect(Math.max(meta.width ?? 0, meta.height ?? 0), url).toBe(512);
        expect(meta.format).toBe('webp');
      }
    }
  });
});

describe('static repository', () => {
  const repo = createStaticRepository();

  it('is the static kind', () => {
    expect(repo.kind).toBe('static');
  });

  it('lists 3 series in order with 7 non-secret works each, ordered by sortOrder', async () => {
    const series = await repo.listSeries();
    expect(series.map((s) => s.slug)).toEqual(SERIES_SLUGS);
    for (const s of series) {
      expect(s.works).toHaveLength(7);
      const orders = s.works.map((w) => w.sortOrder);
      expect(orders).toEqual([...orders].sort((a, b) => a - b));
      expect(s.works.every((w) => w.seriesId === s.id && !w.isSecret)).toBe(true);
    }
  });

  it('never exposes the secret work in lists, series, artwork lookups or artists', async () => {
    const series = await repo.listSeries();
    expect(series.flatMap((s) => s.works).some((w) => w.slug === SECRET)).toBe(false);
    const crew = await repo.getSeries('kiro-2026-crew-of-spirits');
    expect(crew?.works.some((w) => w.isSecret)).toBe(false);
    expect(await repo.getArtwork(SECRET)).toBeNull();
    const artists = await repo.listArtists();
    expect(artists.flatMap((a) => a.works).some((w) => w.artwork.isSecret)).toBe(false);
  });

  it('getSecretArtwork returns the-last-spirit with its series', async () => {
    const secret = await repo.getSecretArtwork();
    expect(secret?.artwork.slug).toBe(SECRET);
    expect(secret?.artwork.isSecret).toBe(true);
    expect(secret?.series.slug).toBe('kiro-2026-crew-of-spirits');
  });

  it('getSeries / getArtwork resolve slugs and return null for unknown ones', async () => {
    expect((await repo.getSeries('kiroween-2025-night-of-specs'))?.title).toBe('Kiroween 2025: Night of Specs');
    expect(await repo.getSeries('nope')).toBeNull();
    const art = await repo.getArtwork('the-spec-reader');
    expect(art?.artwork.title).toBe('The Spec Reader');
    expect(art?.series.slug).toBe('kiroween-2025-night-of-specs');
    expect(await repo.getArtwork('nope')).toBeNull();
  });

  it('groups artists by slugified name, sorted by name, covering every visible work once', async () => {
    const artists = await repo.listArtists();
    const names = artists.map((a) => a.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names.length).toBeGreaterThanOrEqual(4);
    for (const a of artists) {
      expect(a.slug).toBe(slugify(a.name));
      expect(a.works.every((w) => w.artwork.author === a.name)).toBe(true);
    }
    expect(artists.reduce((n, a) => n + a.works.length, 0)).toBe(21);
  });

  it('hands out copies: mutating a result does not affect later calls', async () => {
    const first = await repo.listSeries();
    first[0].works.length = 0;
    first[0].title = 'changed';
    const second = await repo.listSeries();
    expect(second[0].works).toHaveLength(7);
    expect(second[0].title).toBe('Kiro 2025: First Haunting');
  });

  it('loadSeed parses once', () => {
    expect(loadSeed()).toBe(loadSeed());
  });
});

describe('assembly helpers', () => {
  const base = { description: '', overline: '', year: 2025 };
  const series = [
    { ...base, id: 'b', slug: 'b', title: 'B', sortOrder: 1 },
    { ...base, id: 'a', slug: 'a', title: 'A', sortOrder: 0 },
  ];
  const art = (id: string, seriesId: string, sortOrder: number, author: string, isSecret = false) => ({
    id,
    seriesId,
    slug: id,
    title: id.toUpperCase(),
    description: '',
    author,
    year: 2025,
    tags: [],
    imageUrl: 'x',
    thumbUrl: 'x',
    blinkUrl: null,
    width: 1,
    height: 1,
    sortOrder,
    isSecret,
  });
  const artworks = [art('w3', 'a', 2, 'Zed'), art('w1', 'a', 0, 'Amy'), art('w2', 'b', 0, 'Amy'), art('ws', 'a', 1, 'Amy', true), art('orphan', 'zz', 0, 'Amy')];

  it('assembleSeries orders series and works and drops secret/orphan works', () => {
    const out = assembleSeries(series, artworks);
    expect(out.map((s) => s.id)).toEqual(['a', 'b']);
    expect(out[0].works.map((w) => w.id)).toEqual(['w1', 'w3']);
    expect(out[1].works.map((w) => w.id)).toEqual(['w2']);
  });

  it('groupArtists groups across series and sorts by name', () => {
    const artists = groupArtists(assembleSeries(series, artworks));
    expect(artists.map((a) => [a.name, a.slug, a.works.map((w) => w.artwork.id)])).toEqual([
      ['Amy', 'amy', ['w1', 'w2']],
      ['Zed', 'zed', ['w3']],
    ]);
    expect(artists[0].works[1].series.id).toBe('b');
  });

  it('createMemoryRepository returns null when there is no secret work', async () => {
    const repo = createMemoryRepository({ series, artworks: artworks.filter((a) => !a.isSecret) });
    expect(await repo.getSecretArtwork()).toBeNull();
  });
});
