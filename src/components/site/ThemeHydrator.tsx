'use client';
import { useEffect } from 'react';
import { useThemeStore } from '@/stores/theme';

/** Syncs the theme store with the boot script's decision (localStorage choice, clock, ?theme=). */
export function ThemeHydrator() {
  useEffect(() => {
    useThemeStore.getState().hydrate();
  }, []);
  return null;
}
