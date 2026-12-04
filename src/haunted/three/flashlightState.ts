/**
 * Shared, mutable flashlight state written by HauntedScene every frame (no React state). Scene materials
 * (e.g. RevealMaterial paintings) may read it in their own useFrame to feed a `uLight` uniform cheaply:
 *
 *   useFrame(() => {
 *     mat.uniforms.uLight.value.copy(flashlightState.point);
 *     mat.uniforms.uLightOn.value = flashlightState.active ? flashlightState.intensity : 0;
 *   });
 *
 * Never replace the vectors; copy from them.
 */
import { Vector3 } from 'three';

export interface FlashlightState {
  /** world point the beam is aimed at (cursor ray hit, or a point along the ray) */
  point: Vector3;
  /** world position of the light (the camera) */
  origin: Vector3;
  /** true while a haunted scene's flashlight is mounted */
  active: boolean;
  /** 0..1 current flicker-modulated strength */
  intensity: number;
}

export const flashlightState: FlashlightState = {
  point: new Vector3(),
  origin: new Vector3(),
  active: false,
  intensity: 0,
};
