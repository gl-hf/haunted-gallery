'use client';
/**
 * Small generated textures for the hall (no external assets): soft shading for the wall, floor,
 * ceiling and niches (baked "ambient occlusion" gradients in token colours), and the placard atlas.
 * All colours come from `sceneColors()`; fonts from the page's CSS font tokens.
 */
import { CanvasTexture, Color, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { SceneColors } from '@/scene/shell/sceneColors';
import { placardAtlasGrid } from './geometry';

export const PLACARD_CELL = { width: 320, height: 140 } as const;

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTexture(c: HTMLCanvasElement): CanvasTexture {
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  return tex;
}

const tmp = new Color();
function mix(a: Color, b: Color, t: number): string {
  return tmp.lerpColors(a, b, t).getStyle();
}

export interface RoomTextures {
  wall: CanvasTexture;
  floor: CanvasTexture;
  ceiling: CanvasTexture;
  niche: CanvasTexture;
}

/** Wall: vertical gradient (v = 0 at the floor). A soft occlusion band at the floor and a faint one under the ceiling. */
function drawWall(c: SceneColors, haunted: boolean): HTMLCanvasElement {
  const el = canvas(4, 256);
  const ctx = el.getContext('2d');
  if (!ctx) return el;
  const shade = haunted ? c.bg : c.hallFloor;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, mix(c.hallWall, shade, haunted ? 0.35 : 0.22)); // ceiling edge
  g.addColorStop(0.1, c.hallWall.getStyle());
  g.addColorStop(0.78, c.hallWall.getStyle());
  g.addColorStop(0.94, mix(c.hallWall, shade, haunted ? 0.3 : 0.3));
  g.addColorStop(1, mix(c.hallWall, shade, haunted ? 0.6 : 0.62)); // floor contact
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  return el;
}

/** Floor: lighter pool in the middle, occlusion towards the wall. */
function drawFloor(c: SceneColors, haunted: boolean): HTMLCanvasElement {
  const size = 256;
  const el = canvas(size, size);
  const ctx = el.getContext('2d');
  if (!ctx) return el;
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  const dark = haunted ? c.bg : c.muted;
  g.addColorStop(0, mix(c.hallFloor, c.hallWall, haunted ? 0.15 : 0.55));
  g.addColorStop(0.55, mix(c.hallFloor, c.hallWall, haunted ? 0.05 : 0.22));
  g.addColorStop(0.88, c.hallFloor.getStyle());
  g.addColorStop(1, mix(c.hallFloor, dark, haunted ? 0.5 : 0.18));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return el;
}

/** Ceiling: bright centre, gently shaded rim where it meets the wall. */
function drawCeiling(c: SceneColors, haunted: boolean): HTMLCanvasElement {
  const size = 256;
  const el = canvas(size, size);
  const ctx = el.getContext('2d');
  if (!ctx) return el;
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, mix(c.hallCeiling, c.hallWall, 0.7));
  g.addColorStop(0.7, c.hallCeiling.getStyle());
  g.addColorStop(1, mix(c.hallCeiling, haunted ? c.bg : c.hallFloor, haunted ? 0.4 : 0.32));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return el;
}

/**
 * Niche recess (u across, v up): light falls in from the room, so the back is brighter towards the
 * top and centre, with soft inner shadow along the jambs, the arch and the sill.
 */
function drawNiche(c: SceneColors, haunted: boolean): HTMLCanvasElement {
  const w = 128;
  const h = 256;
  const el = canvas(w, h);
  const ctx = el.getContext('2d');
  if (!ctx) return el;
  const back = haunted ? mix(c.hallWall, c.bg, 0.45) : mix(c.hallWall, c.placard, 0.7);
  const shadow = haunted ? mix(c.hallWall, c.bg, 0.85) : mix(c.hallWall, c.hallFloor, 0.75);
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, w, h);
  // occluded at the sill
  const sill = ctx.createLinearGradient(0, h, 0, h * 0.84);
  sill.addColorStop(0, shadow);
  sill.addColorStop(1, back);
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = sill;
  ctx.fillRect(0, h * 0.84, w, h * 0.16);
  // jambs: soft inner shadow on both sides
  const jamb = ctx.createLinearGradient(0, 0, w, 0);
  jamb.addColorStop(0, shadow);
  jamb.addColorStop(0.16, back);
  jamb.addColorStop(0.84, back);
  jamb.addColorStop(1, shadow);
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = jamb;
  ctx.fillRect(0, 0, w, h);
  // arch crown: a radial occlusion at the very top
  const crown = ctx.createRadialGradient(w / 2, h * 0.3, w * 0.2, w / 2, h * 0.3, w * 0.62);
  crown.addColorStop(0, back);
  crown.addColorStop(1, shadow);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = crown;
  ctx.fillRect(0, 0, w, h * 0.3);
  ctx.globalAlpha = 1;
  return el;
}

export function createRoomTextures(colors: SceneColors, haunted: boolean): RoomTextures {
  return {
    wall: canvasTexture(drawWall(colors, haunted)),
    floor: canvasTexture(drawFloor(colors, haunted)),
    ceiling: canvasTexture(drawCeiling(colors, haunted)),
    niche: canvasTexture(drawNiche(colors, haunted)),
  };
}

export function disposeRoomTextures(t: RoomTextures): void {
  t.wall.dispose();
  t.floor.dispose();
  t.ceiling.dispose();
  t.niche.dispose();
}

// ---------------------------------------------------------------------------------------------
// Placards

export interface PlacardEntry {
  author: string;
  title: string;
  series: string;
}

export interface PageFonts {
  serif: string;
  mono: string;
}

/** Font families from the CSS tokens (next/font family names already substituted by the browser). */
export function readPageFonts(): PageFonts {
  const style = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => style?.getPropertyValue(name).trim() || fallback;
  return { serif: read('--font-serif', 'serif'), mono: read('--font-mono', 'monospace') };
}

export function placardFonts(f: PageFonts) {
  return {
    author: `400 26px ${f.serif}`,
    title: `italic 400 23px ${f.serif}`,
    series: `500 12px ${f.mono}`,
  };
}

/** Truncates `text` with an ellipsis so it fits `max` px in the current font. */
export function fitText(ctx: Pick<CanvasRenderingContext2D, 'measureText'>, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

export function createPlacardCanvas(count: number): HTMLCanvasElement {
  const { cols, rows } = placardAtlasGrid(Math.max(1, count));
  return canvas(cols * PLACARD_CELL.width, rows * PLACARD_CELL.height);
}

/** Draws every placard card into the atlas: artist (serif), italic title, series (mono caps). */
export function drawPlacards(el: HTMLCanvasElement, entries: readonly PlacardEntry[], colors: SceneColors, fonts: PageFonts): void {
  const ctx = el.getContext('2d');
  if (!ctx) return;
  const { cols } = placardAtlasGrid(Math.max(1, entries.length));
  const { width: cw, height: ch } = PLACARD_CELL;
  const f = placardFonts(fonts);
  const pad = 20;
  const inset = 3;
  ctx.clearRect(0, 0, el.width, el.height);
  const border = mix(colors.placard, colors.fg, 0.12);
  entries.forEach((e, i) => {
    const x = (i % cols) * cw;
    const y = Math.floor(i / cols) * ch;
    ctx.fillStyle = colors.placard.getStyle();
    ctx.fillRect(x + inset, y + inset, cw - inset * 2, ch - inset * 2);
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + inset + 0.5, y + inset + 0.5, cw - inset * 2 - 1, ch - inset * 2 - 1);
    const max = cw - pad * 2;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = colors.fg.getStyle();
    ctx.font = f.author;
    ctx.fillText(fitText(ctx, e.author, max), x + pad, y + 44);
    ctx.fillStyle = colors.muted.getStyle();
    ctx.font = f.title;
    ctx.fillText(fitText(ctx, e.title, max), x + pad, y + 76);
    ctx.font = f.series;
    const spaced = 'letterSpacing' in ctx;
    if (spaced) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '2.5px';
    ctx.fillText(fitText(ctx, e.series.toUpperCase(), max), x + pad, y + ch - pad - 4);
    if (spaced) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
  });
}
