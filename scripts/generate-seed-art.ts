/**
 * Generates the placeholder seed artworks into public/seed/:
 *   <slug>.webp        detail, 1600px long edge
 *   <slug>-thumb.webp  512px long edge (3D textures, grids)
 *   <slug>-blink.webp  512px, identical to the thumb but with every eye closed
 *   ghost.svg          standalone Kiro-ghost sprite for haunted mode
 *
 * Usage: npm run seed:art            (all works)
 *        npm run seed:art -- <slug>   (only the given slugs)
 * Output is deterministic: the PRNG is seeded from each slug.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { buildArtworkSvg, COMPOSITIONS, ghostSpriteSvg, sizeFor } from './seed-art';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'seed');
const THUMB_EDGE = 512;
const DETAIL_QUALITY = 82;
const THUMB_QUALITY = 78;

function thumbSize(width: number, height: number) {
  const scale = THUMB_EDGE / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function renderArtwork(slug: string) {
  const { orientation } = COMPOSITIONS[slug];
  const { width, height } = sizeFor(orientation);
  const thumb = thumbSize(width, height);
  const open = Buffer.from(buildArtworkSvg(slug));
  const closed = Buffer.from(buildArtworkSvg(slug, { eyesClosed: true }));

  await sharp(open).webp({ quality: DETAIL_QUALITY, effort: 6 }).toFile(path.join(OUT_DIR, `${slug}.webp`));
  await sharp(open).resize(thumb.width, thumb.height).webp({ quality: THUMB_QUALITY, effort: 6 }).toFile(path.join(OUT_DIR, `${slug}-thumb.webp`));
  await sharp(closed).resize(thumb.width, thumb.height).webp({ quality: THUMB_QUALITY, effort: 6 }).toFile(path.join(OUT_DIR, `${slug}-blink.webp`));
  return `${slug}  ${width}x${height}  thumb ${thumb.width}x${thumb.height}`;
}

async function main() {
  const requested = process.argv.slice(2);
  const unknown = requested.filter((s) => !(s in COMPOSITIONS));
  if (unknown.length) {
    console.error(`Unknown slug(s): ${unknown.join(', ')}\nKnown: ${Object.keys(COMPOSITIONS).join(', ')}`);
    process.exit(1);
  }
  const slugs = requested.length ? requested : Object.keys(COMPOSITIONS);

  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(path.join(OUT_DIR, 'ghost.svg'), ghostSpriteSvg() + '\n', 'utf8');
  console.log('ok ghost.svg');

  const started = Date.now();
  // Small batches: SVG filters at 1600px are memory hungry.
  for (let i = 0; i < slugs.length; i += 3) {
    const lines = await Promise.all(slugs.slice(i, i + 3).map(renderArtwork));
    for (const line of lines) console.log(`ok ${line}`);
  }
  console.log(`\nGenerated ${slugs.length} artworks (${slugs.length * 3} WebP files) in ${((Date.now() - started) / 1000).toFixed(1)}s -> ${path.relative(process.cwd(), OUT_DIR)}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
