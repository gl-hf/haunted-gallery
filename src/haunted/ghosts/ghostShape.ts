/**
 * The Kiro ghost drawing (original artwork, not the Kiro logo): rounded white body with a wavy hem,
 * two dark oval eyes and a faint purple glow. Shared by the SVG sprite and the 3D CanvasTexture.
 * Coordinates are in a 100 × 120 viewBox.
 */
export const GHOST_VIEWBOX = { w: 100, h: 120 } as const;

export const GHOST_BODY_PATH =
  'M50 8 C26 8 13 26 13 50 V102 ' +
  'Q17.6 113 22.25 104 Q26.9 96 31.5 104 Q36.1 113 40.75 104 Q45.4 96 50 104 ' +
  'Q54.6 113 59.25 104 Q63.9 96 68.5 104 Q73.1 113 77.75 104 Q82.4 96 87 104 ' +
  'V50 C87 26 74 8 50 8 Z';

export const GHOST_EYES = [
  { cx: 38, cy: 50, rx: 5.6, ry: 8.4 },
  { cx: 62, cy: 50, rx: 5.6, ry: 8.4 },
] as const;

/** Subtle highlight on the dome. */
export const GHOST_SHINE_PATH = 'M30 26 C34 19 41 16 47 16';
