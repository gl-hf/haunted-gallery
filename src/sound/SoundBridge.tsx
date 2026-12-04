'use client';
// Mounted once in the site layout: keeps the SoundManager in sync with the theme store
// (crossfade light <-> haunted layers), ducks music while a painting is focused, and fades
// audio out while the tab is hidden.
import { useEffect } from 'react';
import { useBackdropStore } from '@/stores/backdrop';
import { useSceneStore } from '@/stores/scene';
import { useThemeStore } from '@/stores/theme';
import { sound } from './index';
import { SoundDebugOverlay } from './SoundDebugOverlay';

export function SoundBridge() {
  useEffect(() => {
    sound.setTheme(useThemeStore.getState().theme);
    const unsubscribeTheme = useThemeStore.subscribe((state, prev) => {
      if (state.theme !== prev.theme) sound.setTheme(state.theme);
    });

    const unsubscribeScene = useSceneStore.subscribe((state, prev) => {
      if (state.focusedArtworkId !== prev.focusedArtworkId) sound.duck(state.focusedArtworkId !== null);
    });

    // Scene soundscape follows the backdrop choice (remembered before opt-in). When no backdrop is visible the
    // host stops publishing source positions, so the positional source falls back to "far away".
    sound.setScene(useBackdropStore.getState().scene);
    const unsubscribeBackdrop = useBackdropStore.subscribe((state, prev) => {
      if (state.scene !== prev.scene) sound.setScene(state.scene);
      if (state.visible !== prev.visible && !state.visible) sound.setSceneSource(null);
    });

    // setPaused only drives the master fade; when visible again the mute state still applies.
    const onVisibility = () => sound.setPaused(document.hidden);
    onVisibility();
    document.addEventListener('visibilitychange', onVisibility);

    // Every gesture is a chance to restore sound after a reload or resume a suspended AudioContext.
    // Cheap when sound is already running (one property check).
    const onGesture = () => sound.resumeFromGesture(useThemeStore.getState().theme);
    const gestureEvents = ['pointerdown', 'keydown', 'touchend'] as const;
    for (const ev of gestureEvents) window.addEventListener(ev, onGesture, { capture: true, passive: true });

    return () => {
      unsubscribeTheme();
      unsubscribeScene();
      unsubscribeBackdrop();
      document.removeEventListener('visibilitychange', onVisibility);
      for (const ev of gestureEvents) window.removeEventListener(ev, onGesture, { capture: true });
      sound.setPaused(false);
    };
  }, []);

  return <SoundDebugOverlay />;
}
