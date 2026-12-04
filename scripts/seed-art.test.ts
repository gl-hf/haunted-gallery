import fc from 'fast-check';
import seed from '../seed/seed.json';
import { buildArtworkSvg, COMPOSITIONS, createRng, ghostBodyPath, ghostSpriteSvg, hashString, SERIES_ART, sizeFor } from './seed-art';
import { applyEnv, artworkToRow, parseEnvFile, seriesToRow, storagePathFor } from './seed-art/supabase-seed';
import { seedSchema } from '../src/lib/data/schemas';

const parseSvg = (svg: string) => {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  expect(doc.documentElement.nodeName).toBe('svg');
  return doc;
};

const slugs = Object.keys(COMPOSITIONS);

describe('prng', () => {
  it('is deterministic per seed and stays in [0, 1)', () => {
    fc.assert(
      fc.property(fc.string(), (seedText) => {
        const a = createRng(seedText);
        const b = createRng(seedText);
        for (let i = 0; i < 20; i++) {
          const x = a.next();
          expect(x).toBe(b.next());
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThan(1);
        }
      }),
    );
  });

  it('int() stays within inclusive bounds', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 31 }), fc.integer({ min: -50, max: 50 }), fc.integer({ min: 0, max: 50 }), (s, min, span) => {
        const v = createRng(s).int(min, min + span);
        expect(v).toBeGreaterThanOrEqual(min);
        expect(v).toBeLessThanOrEqual(min + span);
        expect(Number.isInteger(v)).toBe(true);
      }),
    );
  });

  it('hashString is a stable 32-bit hash', () => {
    expect(hashString('the-last-spirit')).toBe(hashString('the-last-spirit'));
    expect(hashString('a')).not.toBe(hashString('b'));
    expect(hashString('x') >>> 0).toBe(hashString('x'));
  });
});

describe('artwork SVG builders', () => {
  it('cover exactly the seed artworks, with matching sizes and series', () => {
    const data = seedSchema.parse(seed);
    expect(new Set(slugs)).toEqual(new Set(data.artworks.map((a) => a.slug)));
    for (const a of data.artworks) {
      const { width, height } = sizeFor(COMPOSITIONS[a.slug].orientation);
      expect([width, height], a.slug).toEqual([a.width, a.height]);
      const seriesSlug = data.series.find((s) => s.id === a.seriesId)!.slug;
      expect(SERIES_ART[seriesSlug]).toContain(a.slug);
    }
  });

  it.each(slugs)('%s builds valid SVG with eyes, grain and a signature', (slug) => {
    const svg = buildArtworkSvg(slug);
    const doc = parseSvg(svg);
    const { width, height } = sizeFor(COMPOSITIONS[slug].orientation);
    expect(doc.documentElement.getAttribute('width')).toBe(String(width));
    expect(doc.documentElement.getAttribute('height')).toBe(String(height));
    expect(doc.querySelectorAll('.ghost').length).toBeGreaterThan(0);
    expect(doc.querySelectorAll('.eye').length).toBeGreaterThanOrEqual(2);
    expect(doc.querySelectorAll('.eye-closed')).toHaveLength(0);
    expect(doc.querySelector('feTurbulence')).not.toBeNull();
    expect(doc.querySelector('.signature')).not.toBeNull();
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    // Every url(#id) reference resolves to a definition.
    for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) expect(doc.getElementById(id), id).not.toBeNull();
  });

  it.each(slugs)('%s blink variant closes every eye and changes nothing else', (slug) => {
    const open = buildArtworkSvg(slug);
    const closed = buildArtworkSvg(slug, { eyesClosed: true });
    expect(closed).not.toBe(open);
    const openDoc = parseSvg(open);
    const closedDoc = parseSvg(closed);
    expect(closedDoc.querySelectorAll('.eye')).toHaveLength(0);
    // Each open eye becomes exactly one closed eye.
    expect(closedDoc.querySelectorAll('.eye-closed').length).toBe(openDoc.querySelectorAll('.eye').length);
    // Removing eye markup (and the open-eye highlights that follow them) leaves identical documents.
    const strip = (s: string) => s.replace(/<(ellipse|path) [^>]*class="eye(-shine|-closed)?"[^>]*\/>/g, '');
    expect(strip(closed)).toBe(strip(open));
  });

  it('is deterministic: same seed -> same string, different seed -> different string', () => {
    for (const slug of slugs) expect(buildArtworkSvg(slug)).toBe(buildArtworkSvg(slug));
    expect(buildArtworkSvg('night-of-specs', { seed: 1 })).not.toBe(buildArtworkSvg('night-of-specs', { seed: 2 }));
  });

  it('the secret work is gold on black with a crown and many watching eyes', () => {
    const doc = parseSvg(buildArtworkSvg('the-last-spirit'));
    expect(doc.querySelectorAll('.eye').length).toBeGreaterThan(100);
    expect(buildArtworkSvg('the-last-spirit')).toContain('#D4A73C');
  });

  it('throws for unknown slugs', () => {
    expect(() => buildArtworkSvg('nope')).toThrow(/nope/);
  });

  it('ghost body path is closed and finite for any size', () => {
    fc.assert(
      fc.property(fc.double({ min: 1, max: 2000, noNaN: true }), fc.double({ min: 1, max: 2, noNaN: true }), fc.integer({ min: 2, max: 8 }), (size, stretch, waves) => {
        const d = ghostBodyPath(size, stretch, waves);
        expect(d.startsWith('M')).toBe(true);
        expect(d.endsWith('Z')).toBe(true);
        expect(d).not.toMatch(/NaN|Infinity/);
        expect(d.match(/Q/g)?.length).toBe(waves + 2);
      }),
    );
  });
});

describe('ghost sprite', () => {
  it('is a 100x120 transparent sprite with separate eyes', () => {
    const svg = ghostSpriteSvg();
    const doc = parseSvg(svg);
    expect(doc.documentElement.getAttribute('viewBox')).toBe('0 0 100 120');
    expect(doc.getElementById('eye-l')?.nodeName).toBe('ellipse');
    expect(doc.getElementById('eye-r')?.nodeName).toBe('ellipse');
    expect(doc.getElementById('body')?.getAttribute('fill')).toBe('#FFFFFF');
    expect(doc.querySelector('rect')).toBeNull();
  });
});

describe('supabase seed helpers', () => {
  it('parseEnvFile handles comments, export, quotes and inline comments', () => {
    const env = parseEnvFile(
      ['# comment', 'export A=1', 'B = "two words"', "C='single'", 'D=plain # trailing', 'E=', 'not a line', 'F="multi\\nline"', ''].join('\r\n'),
    );
    expect(env).toEqual({ A: '1', B: 'two words', C: 'single', D: 'plain', E: '', F: 'multi\nline' });
  });

  it('applyEnv never overrides values that are already set', () => {
    const target: Record<string, string | undefined> = { A: 'keep', B: '' };
    applyEnv({ A: 'new', B: 'fill', C: 'add' }, target);
    expect(target).toEqual({ A: 'keep', B: 'fill', C: 'add' });
  });

  it('maps seed records to rows with storage URLs', () => {
    const data = seedSchema.parse(seed);
    expect(storagePathFor('/seed/a.webp')).toBe('seed/a.webp');
    expect(seriesToRow(data.series[0])).toEqual({
      slug: 'kiro-2025-first-haunting',
      title: 'Kiro 2025: First Haunting',
      overline: data.series[0].overline,
      year: 2025,
      description: data.series[0].description,
      sort_order: 0,
    });
    const row = artworkToRow(data.artworks[0], 'uuid-1', (u) => `https://cdn/${storagePathFor(u)}`);
    expect(row).toMatchObject({
      series_id: 'uuid-1',
      slug: 'the-first-apparition',
      image_url: 'https://cdn/seed/the-first-apparition.webp',
      thumb_url: 'https://cdn/seed/the-first-apparition-thumb.webp',
      blink_url: 'https://cdn/seed/the-first-apparition-blink.webp',
      is_secret: false,
      sort_order: 0,
    });
    expect(row).not.toHaveProperty('id');
  });
});
