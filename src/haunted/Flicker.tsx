'use client';
/**
 * Midnight light-failure transition (requirements 2.6, 9.2, 9.3). While `flickering` is true a full-screen
 * layer in the light-theme colour stutters out like a dying fluorescent tube over the (already haunted) page:
 * three relights within 1.2 s, never more than 3 flashes per second. Reduced motion: one 600 ms fade.
 */
import { useEffect } from 'react';
import { useReducedMotion } from '@/lib/motion';
import { sound } from '@/sound';
import { useThemeStore } from '@/stores/theme';
import s from './haunted.module.css';

export const FLICKER_MS = 1200;
export const FLICKER_REDUCED_MS = 600;

export function Flicker() {
  const flickering = useThemeStore((st) => st.flickering);
  const setFlickering = useThemeStore((st) => st.setFlickering);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!flickering) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (reduced) {
      sound.play('whisper', { intensity: 0.4 });
    } else {
      // high, thin creak = the tube's electrical buzz; the whisper arrives with the dark
      sound.play('creak', { rate: 2.6, intensity: 0.35 });
      timers.push(setTimeout(() => sound.play('creak', { rate: 3.1, intensity: 0.25 }), 540));
      timers.push(setTimeout(() => sound.play('whisper', { intensity: 0.6 }), 950));
    }
    timers.push(setTimeout(() => setFlickering(false), reduced ? FLICKER_REDUCED_MS : FLICKER_MS));
    return () => timers.forEach(clearTimeout);
  }, [flickering, reduced, setFlickering]);

  if (!flickering) return null;
  return <div aria-hidden="true" data-testid="haunt-flicker" className={reduced ? `${s.flicker} ${s.flickerReduced}` : s.flicker} />;
}
