'use client';
/**
 * Mounted once in the site layout (see contracts.ts). Always runs the midnight scheduler and the flicker layer;
 * the haunted effects (flashlight mask, eyes, DOM ghosts, counter) mount only while the theme is haunted,
 * after the visitor entered, and never under /admin. The effects chunk is loaded lazily.
 */
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useSceneStore } from '@/stores/scene';
import { useGhostStore } from '@/stores/ghosts';
import { useThemeStore } from '@/stores/theme';
import { currentHauntFlags } from './flags';
import { Flicker } from './Flicker';
import { MidnightScheduler } from './MidnightScheduler';

const HauntedEffects = dynamic(() => import('./HauntedEffects').then((m) => m.HauntedEffects), { ssr: false });

export function HauntedOverlay() {
  const pathname = usePathname() ?? '/';
  const haunted = useThemeStore((st) => st.theme === 'haunted');
  const entered = useSceneStore((st) => st.phase === 'entered');
  const admin = pathname.startsWith('/admin');

  useEffect(() => {
    if (admin) return;
    const ghosts = useGhostStore.getState();
    // ?demo=unlock: mark all ghosts caught (demo video shortcut; the secret is an easter egg, not protected data)
    if (currentHauntFlags().demoUnlock) ghosts.unlockAll();
    else if (!ghosts.hydrated) ghosts.hydrate();
  }, [admin]);

  if (admin) return null;
  return (
    <>
      <MidnightScheduler />
      <Flicker />
      {haunted && entered ? <HauntedEffects pathname={pathname} /> : null}
    </>
  );
}
