/**
 * CONTRACT FILE: sound ids and the SoundManager API used everywhere.
 * Nothing may create an AudioContext before the user opts in via the sound gate.
 */
import type { AudioSourceHint, BackdropSceneId } from '@/backdrop/contracts';
import type { Theme } from '@/lib/theme';

/** One-shot effects. */
export type SfxId =
  | 'ui-short' // hover on links/buttons
  | 'ui-long' // toggles, view switch
  | 'click' // click a painting / item
  | 'enter' // open an artwork / enter collection
  | 'leave' // close / go back
  | 'text' // text appearing tick
  | 'logo' // logo hover
  | 'creak' // haunted hover creak (floorboard)
  | 'whisper' // haunted: artwork opened
  | 'giggle' // haunted: ghost peeks
  | 'catch' // haunted: ghost caught
  | 'unlock'; // haunted: secret unlocked

/** Continuous layers. */
export type LayerId =
  | 'music' // soft pad / music bed
  | 'room' // room tone (light)
  | 'wind' // wind (light)
  | 'drone' // haunted ambient drone
  | 'line-creak'; // clothesline creak while dragging, intensity 0..1 via setLayerParam

export interface PlayParams {
  /** 0..1 */
  intensity?: number;
  /** pitch multiplier, 1 = normal */
  rate?: number;
  /** stereo position -1 (left) .. 1 (right); used by giggle/whisper/creak (e.g. toward a ghost's screen side) */
  pan?: number;
}

export interface SoundApi {
  /** true after the user chose "Enter with sound" (and audio started). */
  readonly enabled: boolean;
  readonly muted: boolean;
  /** Must be called from a user gesture. Lazily imports Tone.js and starts ambient layers for `theme`. */
  enable(theme: Theme): Promise<void>;
  disable(): void;
  setMuted(muted: boolean): void;
  /** Fire-and-forget; no-op when not enabled or muted. */
  play(id: SfxId, params?: PlayParams): void;
  /** Continuous layer intensity 0..1 (0 = silent). No-op when disabled. */
  setLayer(id: LayerId, intensity: number): void;
  /** Duck music by ~-9 dB while an item is open. */
  duck(on: boolean): void;
  /** Crossfade ambient layers to the theme's set (light: music+room+wind, haunted: drone+wind). */
  setTheme(theme: Theme): void;
  /**
   * Scene soundscape matching the backdrop (null = none). Works before enable (remembered); crossfades over 2.5 s.
   * While a scene plays, room tone and the generic wind are lowered and the haunted drone sits quieter underneath.
   */
  setScene(scene: BackdropSceneId | null): void;
  /**
   * Position of the scene's positional source (waterfall, flock, planet), ~10×/s from the backdrop host.
   * null = no source in view (treated as far away). Cheap (param ramps only); no-op while disabled or muted.
   */
  setSceneSource(hint: AudioSourceHint | null): void;
  subscribe(listener: () => void): () => void;
}
