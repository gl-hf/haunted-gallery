'use client';
import { useEffect } from 'react';
import { sound } from '@/sound';
import { useThemeStore } from '@/stores/theme';

/** Sound cue for an opened artwork: "enter" + music ducking (and a whisper when haunted). */
export function ArtworkOpenSfx() {
  useEffect(() => {
    sound.play('enter');
    sound.duck(true);
    if (useThemeStore.getState().theme === 'haunted') sound.play('whisper');
    return () => {
      sound.duck(false);
      sound.play('leave');
    };
  }, []);
  return null;
}
