/**
 * CONTRACT FILE: integration points between 3D scenes and the haunted-mode module.
 *
 * Scenes render, inside their <Canvas>:
 *   import { HauntedScene } from '@/haunted/three/HauntedScene';
 *   <HauntedScene location="hall" spots={spots} />
 * HauntedScene renders nothing unless theme === 'haunted'. It owns the flashlight (spotlight
 * following the cursor ray), dust, and the 3D ghosts hidden at the given spots.
 *
 * Scenes call `useBlink(enabled, seed)` per portrait and swap thumbUrl -> blinkUrl while it returns true.
 *
 * The site layout renders <HauntedOverlay /> once: watching eyes in corners, DOM flashlight mask
 * on non-3D pages, midnight scheduler + flicker, ghost counter, DOM ghosts on 2D pages.
 */
export type GhostLocation = 'hall' | 'clothesline' | 'page';

export interface GhostSpot {
  /** world position of the hiding spot (e.g. just behind a painting edge) */
  position: [number, number, number];
  /** unit vector pointing from the wall into the room (direction the ghost peeks toward) */
  normal: [number, number, number];
  /** which side of the painting the ghost peeks from */
  side: 'left' | 'right' | 'top';
}
