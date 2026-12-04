/**
 * Pure SVG builders for the seed artworks. No I/O here: `scripts/generate-seed-art.ts` rasterizes the output with sharp.
 * Everything is deterministic: the PRNG is seeded from the artwork slug.
 */
import { crewOfSpirits } from './eras/crew-of-spirits';
import { firstHaunting } from './eras/first-haunting';
import { nightOfSpecs } from './eras/night-of-specs';
import { secret } from './eras/secret';
import { signature } from './motifs';
import { createRng, hashString } from './prng';
import { createContext, n, radialGradient, rect } from './svg';
import { DETAIL_SIZE, type Composition, type Orientation } from './types';

export { ghostSpriteSvg, ghostBodyPath, ghostGeometry } from './ghost';
export { createRng, hashString, mulberry32 } from './prng';
export { DETAIL_SIZE, type Composition, type Orientation } from './types';

/** All seed compositions keyed by artwork slug, in series order. */
export const COMPOSITIONS: Readonly<Record<string, Composition>> = {
  ...firstHaunting,
  ...nightOfSpecs,
  ...crewOfSpirits,
  ...secret,
};

export const SERIES_ART: Readonly<Record<string, readonly string[]>> = {
  'kiro-2025-first-haunting': Object.keys(firstHaunting),
  'kiroween-2025-night-of-specs': Object.keys(nightOfSpecs),
  'kiro-2026-crew-of-spirits': [...Object.keys(crewOfSpirits), ...Object.keys(secret)],
};

export interface BuildOptions {
  /** Draw every eye closed (the "-blink" variant). */
  eyesClosed?: boolean;
  /** Override the PRNG seed (defaults to the slug). */
  seed?: string | number;
}

export function sizeFor(orientation: Orientation): { width: number; height: number } {
  return DETAIL_SIZE[orientation];
}

/** Film-grain filter: monochrome fractal noise soft-light blended over the artwork. */
function grainFilter(id: string, width: number, height: number, seed: number, strength: number): string {
  const spread = 0.18 + strength * 0.5;
  const lo = n(0.5 - spread / 2);
  const hi = n(0.5 + spread / 2);
  return (
    `<filter id="${id}" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}" color-interpolation-filters="sRGB">` +
    `<feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" seed="${seed % 10000}" stitchTiles="stitch" result="noise"/>` +
    '<feColorMatrix in="noise" type="saturate" values="0" result="mono"/>' +
    `<feComponentTransfer in="mono" result="soft"><feFuncR type="table" tableValues="${lo} ${hi}"/><feFuncG type="table" tableValues="${lo} ${hi}"/><feFuncB type="table" tableValues="${lo} ${hi}"/><feFuncA type="linear" slope="0" intercept="1"/></feComponentTransfer>` +
    // `in` is the layer on top, `in2` the backdrop: noise soft-lights over the art, ~0.5 grey is neutral.
    '<feBlend in="soft" in2="SourceGraphic" mode="soft-light" result="grained"/>' +
    '<feComposite in="grained" in2="SourceGraphic" operator="in"/>' +
    '</filter>'
  );
}

/** Builds the full SVG document for one seed artwork. Throws for unknown slugs. */
export function buildArtworkSvg(slug: string, options: BuildOptions = {}): string {
  const composition = COMPOSITIONS[slug];
  if (!composition) throw new Error(`No seed composition for "${slug}"`);
  const { width, height } = sizeFor(composition.orientation);
  const seed = options.seed ?? slug;
  const ctx = createContext(width, height, createRng(seed), Boolean(options.eyesClosed));

  const art = composition.draw(ctx);

  // Signature uses its own stream so it does not shift when a composition changes.
  const sigRng = createRng(`${String(seed)}:signature`);
  const scale = Math.min(width, height) * 0.03;
  const margin = Math.min(width, height) * 0.055;
  const sigX = composition.signatureCorner === 'bottom-left' ? margin + scale * 0.4 : width - margin - scale * 4.2;
  const sigY = height - margin - scale * 0.6;
  const mark = signature(sigRng, sigX, sigY, scale, composition.signature);

  const vignette = composition.vignette ?? 0.35;
  const vignetteFill = radialGradient(ctx, [
    [0.55, '#000000', 0],
    [1, '#000000', vignette],
  ], { r: 0.75 });

  const grainId = 'grain';
  const grainSeed = typeof seed === 'number' ? seed : hashString(seed);
  const defs = grainFilter(grainId, width, height, grainSeed, composition.grain ?? 0.5) + ctx.defs.join('');

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs>${defs}</defs>` +
    `<g filter="url(#${grainId})">${art}${rect(0, 0, width, height, vignetteFill)}${mark}</g>` +
    '</svg>'
  );
}
