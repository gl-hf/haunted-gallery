'use client';
/**
 * Public sound entry point. `sound` is the app-wide SoundManager; Tone.js is loaded only when
 * `sound.enable(theme)` is called from the sound gate's button handler.
 */
import { useSyncExternalStore } from 'react';
import { MUTED_KEY, SOUND_PREF_KEY, SoundManager, type SoundPreference } from './SoundManager';

export type { SfxId, LayerId, PlayParams, SoundApi } from './types';
export { MUTED_KEY, SOUND_PREF_KEY, SoundManager, type SoundPreference };

/**
 * App-wide singleton. Typed as the concrete class (a superset of `SoundApi`: also `setPaused`, `preference`).
 * Cached on globalThis so a hot-module reload (or a duplicated chunk) never creates a second manager with its own
 * engine while the first one keeps holding the AudioContext. Lives outside the React tree, so client navigation
 * and remounts cannot reset it.
 */
const GLOBAL_KEY = '__hauntedGallerySound';
type GlobalWithSound = typeof globalThis & { [GLOBAL_KEY]?: SoundManager };
const g = globalThis as GlobalWithSound;
export const sound: SoundManager = g[GLOBAL_KEY] ?? (g[GLOBAL_KEY] = new SoundManager());

/** The user's last answer at the sound gate ('on' | 'off'), or null if never asked. */
export function readSoundPreference(): SoundPreference | null {
  return sound.preference;
}

const getSnapshot = () => (sound.enabled ? 1 : 0) | (sound.muted ? 2 : 0);
const subscribe = (listener: () => void) => sound.subscribe(listener);

/** Re-renders on enabled/muted changes. Server snapshot: disabled, unmuted. */
export function useSoundState() {
  const v = useSyncExternalStore(subscribe, getSnapshot, () => 0);
  return { enabled: Boolean(v & 1), muted: Boolean(v & 2) };
}
