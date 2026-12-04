import type { AudioSourceHint } from '../../contracts';
import { LAYERS, PLANET, TURN } from './config';
import { clamp01, layerX, wrapCentered } from './wrap';

/**
 * Where the planet's low hum sits: stereo `pan` = planet screen x / half the visible width (beyond ±1 = off-screen),
 * `proximity` = 1 when the planet faces the viewer, falling to 0 when it is half a turn behind.
 * Writes into `out` (no allocation) and returns it.
 */
export function planetAudio(pan: number, parallaxX: number, aspect: number, out: AudioSourceHint): AudioSourceHint {
  const a = Math.max(1e-3, aspect);
  const x = layerX(PLANET.u, pan, 0, TURN, parallaxX * LAYERS.planet.parallax * a);
  out.pan = x / (a / 2);
  const k = clamp01(1 - Math.abs(wrapCentered(PLANET.u - pan)) * 2);
  out.proximity = k * k;
  return out;
}
