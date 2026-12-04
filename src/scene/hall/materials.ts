'use client';
/**
 * Hall-only materials and allocation-free mutators (three.js objects are mutated from effects and
 * frames through these functions, keeping the React Compiler `react-hooks/immutability` lint quiet).
 *
 * PlacardMaterial: unlit atlas sampler with the same cheap haunted light pool as RevealMaterial
 * (`brightness = ambient + (1 - ambient) * 1.15 * falloff` when haunted) and scene fog.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  type Camera,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Texture,
} from 'three';
import type { MeshData } from './geometry';
import { REVEAL_LIGHT_OFF } from '@/scene/reveal/RevealMaterial';

const vertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uHaunted;
uniform vec3 uLight;
uniform float uLightRadius;
uniform float uAmbient;
varying vec2 vUv;
varying vec3 vWorldPos;
#include <fog_pars_fragment>
void main() {
  vec4 tex = texture2D(uMap, vUv);
  float falloff = 1.0 - smoothstep(0.0, max(uLightRadius, 1e-3), distance(vWorldPos, uLight));
  float lit = mix(1.0, uAmbient + (1.0 - uAmbient) * 1.15 * falloff, uHaunted);
  float a = tex.a * uOpacity;
  if (a < 0.002) discard;
  gl_FragColor = vec4(tex.rgb * lit, a);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

export function createPlacardMaterial(map: Texture): ShaderMaterial {
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uMap: { value: null },
        uOpacity: { value: 0 },
        uHaunted: { value: 0 },
        uLight: { value: new Vector3(...REVEAL_LIGHT_OFF) },
        uLightRadius: { value: 1.8 },
        uAmbient: { value: 0.04 },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
  // UniformsUtils.merge clones values; assign the texture afterwards so it is shared, not cloned.
  material.uniforms.uMap.value = map;
  return material;
}

/** Placard per-frame values. */
export function updatePlacards(material: ShaderMaterial, opacity: number, haunted: boolean, light: { x: number; y: number; z: number } | null): void {
  material.uniforms.uOpacity.value = opacity;
  material.uniforms.uHaunted.value = haunted ? 1 : 0;
  setLightUniform(material, light);
}

/** BufferGeometry from pure vertex data. */
export function toBufferGeometry(data: MeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data.positions, 3));
  g.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  g.setIndex(new BufferAttribute(data.indices, 1));
  g.computeBoundingSphere();
  return g;
}

/** Points a `uLight` uniform at the flashlight (or switches it off). */
export function setLightUniform(material: ShaderMaterial, point: { x: number; y: number; z: number } | null): void {
  const v = material.uniforms.uLight?.value as Vector3 | undefined;
  if (!v) return;
  if (point) v.set(point.x, point.y, point.z);
  else v.set(REVEAL_LIGHT_OFF[0], REVEAL_LIGHT_OFF[1], REVEAL_LIGHT_OFF[2]);
}

/** Disables raycasting for a subtree (decorative meshes must not catch the flashlight or pointer events). */
export function disableRaycast(root: Object3D | null): void {
  root?.traverse((o) => {
    o.raycast = noRaycast;
    o.userData.hauntedIgnore = true;
  });
}
/** `raycast` replacement for meshes that must never be hit. */
export function noRaycast(): void {}

/** Sets the side of a material (RevealMaterial room surfaces are seen from inside). */
export function setDoubleSided(material: { side: number; needsUpdate: boolean }): void {
  if (material.side !== DoubleSide) {
    material.side = DoubleSide;
    material.needsUpdate = true;
  }
}

/** Places a painting group: base position pushed along the normal by `lift`, uniform scale. */
export function placePainting(
  group: Object3D,
  mesh: Object3D,
  position: readonly number[],
  normal: readonly number[],
  lift: number,
  width: number,
  height: number,
  scale: number,
): void {
  group.position.set(position[0] + normal[0] * lift, position[1], position[2] + normal[2] * lift);
  mesh.scale.set(width * scale, height * scale, 1);
}

/** Moves the camera to `pos`, looks at `target` and updates the FOV only when it changed. */
export function applyCamera(camera: Camera, pos: Vector3, target: Vector3, fov: number): void {
  camera.position.copy(pos);
  camera.lookAt(target);
  const cam = camera as PerspectiveCamera;
  if (cam.isPerspectiveCamera && Math.abs(cam.fov - fov) > 1e-4) {
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }
}

/** Reveal backdrop: lerps the scene background and fog colour from the preloader colour to the hall colours. */
export function applyBackdrop(scene: Scene, color: Color, from: Color, to: Color, fogFrom: Color, fogTo: Color, k: number): void {
  color.lerpColors(from, to, k);
  scene.background = color;
  const fog = scene.fog as { color?: Color } | null;
  fog?.color?.lerpColors(fogFrom, fogTo, k);
}

/** Restores the theme background after the reveal (SceneCanvas owns it from here on). */
export function restoreBackdrop(scene: Scene, bg: Color, fogColor: Color): void {
  scene.background = bg;
  const fog = scene.fog as { color?: Color } | null;
  fog?.color?.copy(fogColor);
}
