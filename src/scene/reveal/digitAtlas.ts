/**
 * 10-glyph digit atlas ("0".."9" side by side) used by the Lattice labels. Drawn with the page's
 * mono font (`--font-mono`, already loaded by next/font, so no font fetch). Only the alpha channel
 * is sampled; the shader applies the theme colour.
 */
export const ATLAS_CELL_W = 24;
export const ATLAS_CELL_H = 40;

export function createDigitAtlasCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_CELL_W * 10;
  canvas.height = ATLAS_CELL_H;
  drawDigitAtlas(canvas);
  return canvas;
}

/** (Re)draws the digits; returns false when 2D canvas is unavailable. */
export function drawDigitAtlas(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim() || 'monospace';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = `500 ${Math.round(ATLAS_CELL_H * 0.78)}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'white'; // alpha mask only
  for (let d = 0; d < 10; d++) ctx.fillText(String(d), d * ATLAS_CELL_W + ATLAS_CELL_W / 2, ATLAS_CELL_H / 2 + 1);
  return true;
}
