'use client';
/**
 * Rendered by each scene inside its <Canvas> (see contracts.ts):
 *   <HauntedScene location="hall" spots={spots} />
 * Renders nothing unless the theme is haunted and the visitor has entered. Owns the flashlight SpotLight,
 * the dust motes (skipped under reduced motion) and the 3D ghosts hosted at `spots`
 * (hall: both uncaught hall ghosts, one visible at a time; clothesline: the lowest uncaught line ghost per visit).
 */
import { useEffect, useMemo, useState } from 'react';
import { PlaneGeometry } from 'three';
import { useReducedMotion } from '@/lib/motion';
import { readCaughtSnapshot } from '@/stores/ghosts';
import { useSceneStore } from '@/stores/scene';
import { useThemeStore } from '@/stores/theme';
import type { GhostLocation, GhostSpot } from '../contracts';
import { currentHauntFlags } from '../flags';
import { acquireGhostTexture, releaseGhostTexture } from '../ghosts/ghostTexture';
import { ghostConfig } from '../ghosts/machine';
import { hostedGhosts } from '../ghosts/registry';
import { Dust } from './Dust';
import { Flashlight3D } from './Flashlight3D';
import { Ghost3D, GHOST_SIZE, type GhostHost } from './Ghost3D';

export function HauntedScene({ location, spots }: { location: GhostLocation; spots: GhostSpot[] }) {
  const haunted = useThemeStore((s) => s.theme === 'haunted');
  const entered = useSceneStore((s) => s.phase === 'entered');
  if (!haunted || !entered) return null;
  return <HauntedSceneContent location={location} spots={spots} />;
}

function HauntedSceneContent({ location, spots }: { location: GhostLocation; spots: GhostSpot[] }) {
  const reduced = useReducedMotion();
  // One visit = one mount: the hosted set is fixed now.
  const [hosted] = useState(() => hostedGhosts(location, readCaughtSnapshot()));
  const [config] = useState(() => ghostConfig({ stay: currentHauntFlags().ghostsNow }));
  const host = useMemo<GhostHost>(() => ({ showing: null }), []);
  const geometry = useMemo(() => new PlaneGeometry(GHOST_SIZE, GHOST_SIZE), []);
  const texture = useMemo(() => acquireGhostTexture(), []);

  useEffect(
    () => () => {
      geometry.dispose();
      releaseGhostTexture();
    },
    [geometry],
  );

  return (
    <>
      <Flashlight3D reduced={reduced} />
      {reduced ? null : <Dust />}
      {spots.length
        ? hosted.map((id) => (
            <Ghost3D key={id} id={id} spots={spots} host={host} geometry={geometry} texture={texture} config={config} reduced={reduced} />
          ))
        : null}
    </>
  );
}
