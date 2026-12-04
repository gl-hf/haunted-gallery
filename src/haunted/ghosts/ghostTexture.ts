'use client';
/**
 * One shared 256 px CanvasTexture of the ghost drawing for all 3D ghosts (requirement 10.1).
 * Colours come from the tokens (`--ghost-body`, `--ghost-eye`, `--ghost-glow`). Ref-counted; disposed when unused.
 */
import { CanvasTexture, SRGBColorSpace } from 'three';
import { GHOST_BODY_PATH, GHOST_EYES, GHOST_VIEWBOX } from './ghostShape';

let texture: CanvasTexture | null = null;
let users = 0;

function token(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function draw(): HTMLCanvasElement {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof Path2D === 'undefined') return canvas;
  // Fit the 100×120 drawing into the square with room for the glow.
  const scale = (size * 0.78) / GHOST_VIEWBOX.h;
  const ox = (size - GHOST_VIEWBOX.w * scale) / 2;
  const oy = (size - GHOST_VIEWBOX.h * scale) / 2;
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  const body = new Path2D(GHOST_BODY_PATH);
  // fallbacks only matter when tokens are missing (tests); they mirror tokens.css
  ctx.shadowColor = token('--ghost-glow', 'rgba(157,134,255,0.55)'); // token-guard-ignore: mirrors --ghost-glow
  ctx.shadowBlur = 14 * scale;
  ctx.fillStyle = token('--ghost-body', '#f7f6ff'); // token-guard-ignore
  ctx.fill(body);
  ctx.shadowBlur = 0;
  ctx.fillStyle = token('--ghost-eye', '#15121f'); // token-guard-ignore
  for (const e of GHOST_EYES) {
    ctx.beginPath();
    ctx.ellipse(e.cx, e.cy, e.rx, e.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  return canvas;
}

/** Width / height of the plane that shows the texture without distortion. */
export const GHOST_TEXTURE_ASPECT = 1;

export function acquireGhostTexture(): CanvasTexture {
  if (!texture) {
    texture = new CanvasTexture(draw());
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 2;
  }
  users++;
  return texture;
}

export function releaseGhostTexture() {
  users = Math.max(0, users - 1);
  if (users === 0 && texture) {
    texture.dispose();
    texture = null;
  }
}
