'use client';
/**
 * The 3D flashlight (requirement 3.1, 10.1, 10.2): exactly one SpotLight placed at the camera and aimed at the
 * point under the cursor (ray hit against scene meshes, else a point along the ray). Warm beam, soft penumbra,
 * no shadows, subtle battery flicker. Writes `flashlightState` for painting shaders. No allocations per frame.
 */
import { useFrame, useThree, type RootState } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Object3D, Raycaster, Vector3, type Intersection, type Mesh, type Scene, type SpotLight } from 'three';
import { flickerNoise, smoothFactor } from '../flashlightMath';
import { flashlightState } from './flashlightState';
import { tokenColor } from './tokenColor';

const BASE_INTENSITY = 14;
const FALLBACK_DISTANCE = 8;

/** Mutable per-instance rig (three objects are mutated in effects / frames, never during render). */
interface Rig {
  target: Object3D;
  raycaster: Raycaster;
  hits: Intersection[];
  aim: Vector3;
  smoothed: Vector3;
  primed: boolean;
}

function createRig(): Rig {
  return { target: new Object3D(), raycaster: new Raycaster(), hits: [], aim: new Vector3(), smoothed: new Vector3(), primed: false };
}

function attachRig(rig: Rig, scene: Scene, light: SpotLight | null) {
  scene.add(rig.target);
  if (light) light.target = rig.target;
  return () => {
    scene.remove(rig.target);
    flashlightState.active = false;
    flashlightState.intensity = 0;
  };
}

function updateRig(rig: Rig, light: SpotLight, state: RootState, delta: number, reduced: boolean) {
  const cam = state.camera;
  rig.raycaster.setFromCamera(state.pointer, cam);
  rig.hits.length = 0;
  rig.raycaster.intersectObjects(state.scene.children, true, rig.hits);
  let found = false;
  for (let i = 0; i < rig.hits.length; i++) {
    const o = rig.hits[i].object as Mesh;
    if (!o.isMesh || o.userData.hauntedIgnore) continue;
    rig.aim.copy(rig.hits[i].point);
    found = true;
    break;
  }
  if (!found) rig.aim.copy(rig.raycaster.ray.origin).addScaledVector(rig.raycaster.ray.direction, FALLBACK_DISTANCE);

  if (!rig.primed) {
    rig.smoothed.copy(rig.aim);
    rig.primed = true;
  } else {
    rig.smoothed.lerp(rig.aim, smoothFactor(Math.min(delta, 0.05) * 1000, 80));
  }

  light.position.copy(cam.position);
  rig.target.position.copy(rig.smoothed);
  rig.target.updateMatrixWorld();
  const f = reduced ? 1 : flickerNoise(state.clock.elapsedTime);
  light.intensity = BASE_INTENSITY * f;

  flashlightState.point.copy(rig.smoothed);
  flashlightState.origin.copy(cam.position);
  flashlightState.active = true;
  flashlightState.intensity = f;
  // keep animating when the canvas runs in demand mode
  state.invalidate();
}

export function Flashlight3D({ reduced }: { reduced: boolean }) {
  const light = useRef<SpotLight>(null);
  const scene = useThree((s) => s.scene);
  const rig = useMemo(() => createRig(), []);
  const color = useMemo(() => tokenColor('--flashlight-beam'), []);

  useEffect(() => attachRig(rig, scene, light.current), [rig, scene]);

  useFrame((state, delta) => {
    if (light.current) updateRig(rig, light.current, state, delta, reduced);
  });

  return (
    <spotLight
      ref={light}
      color={color}
      intensity={BASE_INTENSITY}
      angle={0.34}
      penumbra={0.6}
      decay={1.2}
      distance={40}
      castShadow={false}
    />
  );
}
