/**
 * Client-side image pipeline for the admin: validate, decode and re-encode to WebP.
 * Detail 2048px and thumbnail 512px on the long edge (never upscaled); optional blink image at the thumbnail size.
 * `fitWithin` and `validateImageFile` are pure; the rest needs a browser (createImageBitmap + canvas).
 */

export const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
/** Sum of the encoded WebP files for one artwork. Keeps the free storage tier small. */
export const MAX_ENCODED_BYTES = 4 * 1024 * 1024;
export const DETAIL_EDGE = 2048;
export const THUMB_EDGE = 512;
export const DETAIL_QUALITY = 0.86;
export const THUMB_QUALITY = 0.82;

export interface Size {
  width: number;
  height: number;
}

/**
 * Scales (w, h) so the long edge is at most `maxEdge`, keeping the aspect ratio and never upscaling.
 * Returns whole pixels, at least 1px per side.
 */
export function fitWithin(w: number, h: number, maxEdge: number): Size {
  if (!(w > 0 && h > 0 && maxEdge > 0) || !Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(maxEdge)) {
    throw new RangeError(`fitWithin needs positive finite sizes (got ${w}x${h}, max ${maxEdge})`);
  }
  const width = Math.round(w);
  const height = Math.round(h);
  const max = Math.floor(maxEdge);
  const long = Math.max(width, height);
  if (long <= max) return { width: Math.max(1, width), height: Math.max(1, height) };
  const scale = max / long;
  return width >= height
    ? { width: max, height: Math.min(max, Math.max(1, Math.round(height * scale))) }
    : { width: Math.min(max, Math.max(1, Math.round(width * scale))), height: max };
}

/**
 * True when two sizes have the same aspect ratio within `tolerance` (relative, default 1%).
 * Used to decide whether a stored blink frame still fits a newly picked main image.
 */
export function sameAspect(a: Size, b: Size, tolerance = 0.01): boolean {
  if (!(a.width > 0 && a.height > 0 && b.width > 0 && b.height > 0)) return false;
  const ra = a.width / a.height;
  const rb = b.width / b.height;
  return Math.abs(ra - rb) / Math.max(ra, rb) <= tolerance;
}

/** Returns an error message for files the pipeline should not try, or null. */
export function validateImageFile(file: { type: string; size: number }): string | null {
  if (!file.type || !file.type.startsWith('image/')) return 'Choose an image file (JPEG, PNG, WebP…).';
  if (file.size <= 0) return 'This file is empty.';
  if (file.size > MAX_SOURCE_BYTES) return `Images must be 15 MB or smaller (this one is ${formatBytes(file.size)}).`;
  return null;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Source rectangle that crops `src` to the aspect ratio of `target` (centred "cover"). */
export function coverCrop(src: Size, target: Size): { sx: number; sy: number; sw: number; sh: number } {
  const srcAspect = src.width / src.height;
  const targetAspect = target.width / target.height;
  if (Math.abs(srcAspect - targetAspect) < 1e-6) return { sx: 0, sy: 0, sw: src.width, sh: src.height };
  if (srcAspect > targetAspect) {
    const sw = src.height * targetAspect;
    return { sx: (src.width - sw) / 2, sy: 0, sw, sh: src.height };
  }
  const sh = src.width / targetAspect;
  return { sx: 0, sy: (src.height - sh) / 2, sw: src.width, sh };
}

export interface EncodedImage extends Size {
  blob: Blob;
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
type Ctx2D = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

function makeCanvas(size: Size): { canvas: AnyCanvas; ctx: Ctx2D } {
  const canvas: AnyCanvas =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size.width, size.height) : Object.assign(document.createElement('canvas'), size);
  const ctx = canvas.getContext('2d') as Ctx2D | null;
  if (!ctx) throw new Error('This browser cannot process images (no 2D canvas).');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

async function canvasToWebp(canvas: AnyCanvas, quality: number): Promise<Blob> {
  const blob =
    'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type: 'image/webp', quality })
      : await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
  if (!blob) throw new Error('Could not encode the image.');
  // Browsers without a WebP encoder silently fall back to PNG.
  if (blob.type !== 'image/webp') throw new Error('This browser cannot encode WebP. Try Chrome, Edge or Firefox.');
  return blob;
}

/**
 * Draws `source` into `target`, halving in steps for large reductions so detail does not alias.
 */
function drawScaled(source: CanvasImageSource, target: Size, crop: ReturnType<typeof coverCrop>): AnyCanvas {
  let current: CanvasImageSource = source;
  let rect = crop;
  while (rect.sw / 2 >= target.width * 1.0001 && rect.sh / 2 >= target.height * 1.0001) {
    const half = { width: Math.max(1, Math.round(rect.sw / 2)), height: Math.max(1, Math.round(rect.sh / 2)) };
    const step = makeCanvas(half);
    step.ctx.drawImage(current, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, half.width, half.height);
    current = step.canvas;
    rect = { sx: 0, sy: 0, sw: half.width, sh: half.height };
  }
  const out = makeCanvas(target);
  out.ctx.drawImage(current, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, target.width, target.height);
  return out.canvas;
}

async function decode(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This image could not be decoded. Try a JPEG, PNG or WebP file.');
  }
}

/**
 * Re-encodes `file` as WebP with its long edge at most `maxEdge`.
 * With `exactSize` the image is centre-cropped to that size instead (used for the blink variant).
 */
export async function resizeToWebp(file: Blob, maxEdge: number, quality: number, exactSize?: Size): Promise<EncodedImage> {
  const bitmap = await decode(file);
  try {
    return await encodeBitmap(bitmap, maxEdge, quality, exactSize);
  } finally {
    bitmap.close();
  }
}

async function encodeBitmap(bitmap: ImageBitmap, maxEdge: number, quality: number, exactSize?: Size): Promise<EncodedImage> {
  const src = { width: bitmap.width, height: bitmap.height };
  const target = exactSize ?? fitWithin(src.width, src.height, maxEdge);
  const crop = exactSize ? coverCrop(src, exactSize) : { sx: 0, sy: 0, sw: src.width, sh: src.height };
  const canvas = drawScaled(bitmap, target, crop);
  const blob = await canvasToWebp(canvas, quality);
  return { blob, ...target };
}

export interface PreparedImages {
  detail: EncodedImage;
  thumb: EncodedImage;
}

/** Validates and encodes the main image: detail (2048) + thumb (512) from one decode. */
export async function prepareMainImage(file: File): Promise<PreparedImages> {
  const invalid = validateImageFile(file);
  if (invalid) throw new Error(invalid);
  const bitmap = await decode(file);
  try {
    const detail = await encodeBitmap(bitmap, DETAIL_EDGE, DETAIL_QUALITY);
    const thumb = await encodeBitmap(bitmap, THUMB_EDGE, THUMB_QUALITY);
    return { detail, thumb };
  } finally {
    bitmap.close();
  }
}

/** Encodes the "eyes closed" variant at exactly the thumbnail size so it can swap in place. */
export async function prepareBlinkImage(file: File, thumbSize: Size): Promise<EncodedImage> {
  const invalid = validateImageFile(file);
  if (invalid) throw new Error(invalid);
  return resizeToWebp(file, THUMB_EDGE, THUMB_QUALITY, thumbSize);
}

/** Error message when the encoded files are larger than the per-artwork budget, else null. */
export function checkEncodedBudget(blobs: (Blob | null | undefined)[]): string | null {
  const total = blobs.reduce((sum, b) => sum + (b?.size ?? 0), 0);
  return total > MAX_ENCODED_BYTES
    ? `The encoded images are ${formatBytes(total)}; the limit is ${formatBytes(MAX_ENCODED_BYTES)}. Try a simpler image.`
    : null;
}
