import type { ArtContext } from './svg';

export type Orientation = 'portrait' | 'landscape';

/** Detail pixel sizes: portrait 4:5, landscape 4:3. */
export const DETAIL_SIZE: Record<Orientation, { width: number; height: number }> = {
  portrait: { width: 1280, height: 1600 },
  landscape: { width: 1600, height: 1200 },
};

export interface Composition {
  orientation: Orientation;
  /** Colour of the small signature mark. */
  signature: string;
  signatureCorner?: 'bottom-left' | 'bottom-right';
  /** Grain strength 0..1 (default 0.5). */
  grain?: number;
  /** Vignette darkness 0..1 (default 0.35). */
  vignette?: number;
  draw(ctx: ArtContext): string;
}
