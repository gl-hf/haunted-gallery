'use client';
/**
 * RevealMaterial — one ShaderMaterial program for every painting/print/wall that "reveals" itself:
 * glowing UV-grid wireframe + panel border drawn top-down behind a vertical mask → emissive
 * white flash → textured solid with briefly glowing seams. `toneMapped: false`, supports scene fog
 * and InstancedMesh (`instanceMatrix`).
 *
 * Uniforms (also exposed as properties: `mat.uReveal = 0.4` works):
 * | uniform        | type      | meaning                                                                 |
 * |----------------|-----------|-------------------------------------------------------------------------|
 * | `uMap`         | Texture   | artwork texture (sRGB). `null` → `uBaseColor`.                          |
 * | `uHasMap`      | float     | 1 when `uMap` is set (useRevealMaterial manages it).                    |
 * | `uReveal`      | float     | normalised reveal time 0..1 (phases = `revealPhases` in timeline.ts).   |
 * | `uLineColor`   | Color     | wireframe / flash colour (`--reveal-line`).                             |
 * | `uBaseColor`   | Color     | surface colour without a map (`--hall-wall` by default).                |
 * | `uOpacity`     | float     | overall opacity multiplier.                                             |
 * | `uTime`        | float     | seconds, drives the line shimmer.                                       |
 * | `uGrid`        | vec2      | wireframe cells across U and V (default 6×8).                           |
 * | `uHaunted`     | float     | 0/1. 1 → flashlight lighting below; 0 → full brightness.                |
 * | `uLight`       | vec3      | world-space flashlight hit point (far away = unlit).                    |
 * | `uLightRadius` | float     | world-space radius of the light pool.                                   |
 * | `uAmbient`     | float     | brightness outside the pool when haunted (0..1, default 0.08).          |
 *
 * Haunted lighting (cheap, no real lights): `brightness = uAmbient + (1 - uAmbient) * 1.15 * falloff`
 * with `falloff = 1 - smoothstep(0, uLightRadius, distance(worldPos, uLight))`; 1.0 when not haunted.
 *
 * Driving it (hall / clothesline):
 * ```tsx
 * const progress = useRevealTimeline({ key: series.id, delay: i * 0.12 });
 * const material = useRevealMaterial(texture, { grid: [5, 7] });   // theme colours + uHaunted handled
 * useFrame(({ clock }) => {
 *   updateReveal(material, progress.current, clock.elapsedTime);
 *   // haunted: the flashlight owner raycasts the cursor and shares the hit point, e.g. via a ref
 *   setRevealLight(material, flashlightHit.current);   // null → light off (dark painting)
 * });
 * return <mesh geometry={sharedPlane} material={material} />;
 * ```
 * One material per painting (uniforms differ) still compiles ONE shader program. Prefer
 * `useRevealMaterial` (memoised, disposed on unmount, theme-synced). JSX form is also available
 * after importing this module: `<revealMaterial uMap={tex} uReveal={0.5} transparent />`.
 */
import { useLayoutEffect, useMemo } from 'react';
import { extend, type ThreeElement } from '@react-three/fiber';
import { shaderMaterial } from '@react-three/drei';
import { Color, ShaderMaterial, UniformsLib, Vector2, Vector3, type Texture } from 'three';
import { assignProps } from '@/scene/shell/mutate';
import { useIsHaunted, useSceneColors } from '@/scene/shell/sceneColors';

const vertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
#include <fog_pars_vertex>

void main() {
  vUv = uv;
  vec4 local = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
  #endif
  vec4 world = modelMatrix * local;
  vWorldPos = world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uReveal;
uniform vec3 uLineColor;
uniform vec3 uBaseColor;
uniform float uOpacity;
uniform float uTime;
uniform vec2 uGrid;
uniform float uHaunted;
uniform vec3 uLight;
uniform float uLightRadius;
uniform float uAmbient;

varying vec2 vUv;
varying vec3 vWorldPos;
#include <fog_pars_fragment>

// Anti-aliased ~1px lines of a UV grid (screen-space width via derivatives).
float gridLines(vec2 uv, vec2 cells) {
  vec2 g = uv * cells;
  vec2 w = max(fwidth(g), vec2(1e-4));
  vec2 d = abs(fract(g - 0.5) - 0.5) / w;
  return 1.0 - min(min(d.x, d.y), 1.0);
}

// Panel border about px pixels wide.
float borderLine(vec2 uv, float px) {
  vec2 w = max(fwidth(uv), vec2(1e-5));
  vec2 d = min(uv, 1.0 - uv) / w;
  return 1.0 - smoothstep(px * 0.5, px, min(d.x, d.y));
}

void main() {
  // --- phases: keep in sync with revealPhases() in timeline.ts ---
  float t = clamp(uReveal, 0.0, 1.0);
  float mask = smoothstep(0.0, 0.35, t);
  float wire = smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(0.55, 0.9, t));
  float glow = smoothstep(0.35, 0.5, t) * (1.0 - smoothstep(0.5, 0.8, t));
  float solid = smoothstep(0.5, 0.85, t);

  // Top-down mask (uv.y = 1 is the top edge) with a soft, bright sweep front.
  const float EDGE = 0.06;
  float front = 1.0 - mask * (1.0 + EDGE);
  float visible = smoothstep(front, front + EDGE, vUv.y);
  float frontLine = 1.0 - smoothstep(0.0, EDGE * 0.5, abs(vUv.y - front - EDGE * 0.5));

  float shimmer = 0.85 + 0.15 * sin(uTime * 5.0 + vUv.y * 30.0);
  float lines = max(gridLines(vUv, uGrid) * 0.55, borderLine(vUv, 1.5));
  float wireA = clamp(lines * shimmer + frontLine * 0.8, 0.0, 1.0) * wire;
  float seams = borderLine(vUv, 2.0) * solid * (1.0 - smoothstep(0.85, 1.0, t)) * 0.8;

  vec3 base = mix(uBaseColor, texture2D(uMap, vUv).rgb, uHasMap);
  float falloff = 1.0 - smoothstep(0.0, max(uLightRadius, 1e-3), distance(vWorldPos, uLight));
  float lit = mix(1.0, uAmbient + (1.0 - uAmbient) * 1.15 * falloff, uHaunted);

  vec3 col = mix(uLineColor * wireA, base * lit, solid) + uLineColor * (glow + seams);
  float alpha = visible * clamp(max(solid, max(wireA, glow)), 0.0, 1.0) * uOpacity;
  if (alpha < 0.002) discard;

  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** A point far outside any scene: "flashlight not hitting anything". */
export const REVEAL_LIGHT_OFF: Readonly<[number, number, number]> = [1e5, 1e5, 1e5];

export const RevealMaterialImpl = shaderMaterial(
  {
    uMap: null as Texture | null,
    uHasMap: 0,
    uReveal: 0,
    uLineColor: new Color(1, 1, 1),
    uBaseColor: new Color(1, 1, 1),
    uOpacity: 1,
    uTime: 0,
    uGrid: new Vector2(6, 8),
    uHaunted: 0,
    uLight: new Vector3(...REVEAL_LIGHT_OFF),
    uLightRadius: 1.2,
    uAmbient: 0.08,
    // three refreshes these when material.fog is true and the scene has fog
    fogColor: UniformsLib.fog.fogColor.value as Color,
    fogNear: UniformsLib.fog.fogNear.value as number,
    fogFar: UniformsLib.fog.fogFar.value as number,
    fogDensity: UniformsLib.fog.fogDensity.value as number,
  },
  vertexShader,
  fragmentShader,
  (material) => {
    if (!material) return;
    material.fog = true;
    material.transparent = true;
    material.toneMapped = false;
  },
);

/** Instance type with typed uniform accessors. */
export type RevealMaterial = ShaderMaterial & {
  uMap: Texture | null;
  uHasMap: number;
  uReveal: number;
  uLineColor: Color;
  uBaseColor: Color;
  uOpacity: number;
  uTime: number;
  uGrid: Vector2;
  uHaunted: number;
  uLight: Vector3;
  uLightRadius: number;
  uAmbient: number;
};

extend({ RevealMaterial: RevealMaterialImpl });

declare module '@react-three/fiber' {
  interface ThreeElements {
    revealMaterial: ThreeElement<typeof RevealMaterialImpl>;
  }
}

export function createRevealMaterial(): RevealMaterial {
  return new RevealMaterialImpl() as unknown as RevealMaterial;
}

/**
 * Per-frame update (allocation-free, lint-friendly): `uReveal` and optionally `uTime`.
 * Use it instead of `material.uReveal = …` on a material returned by a hook, which the
 * React Compiler lint rule `react-hooks/immutability` rejects.
 */
export function updateReveal(material: RevealMaterial, reveal: number, time?: number): void {
  material.uReveal = reveal;
  if (time !== undefined) material.uTime = time;
}

/** Points the haunted light pool at `point` (world space); `null` turns it off. Allocation-free. */
export function setRevealLight(material: RevealMaterial, point: { x: number; y: number; z: number } | null, radius?: number): void {
  if (point) material.uLight.set(point.x, point.y, point.z);
  else material.uLight.set(REVEAL_LIGHT_OFF[0], REVEAL_LIGHT_OFF[1], REVEAL_LIGHT_OFF[2]);
  if (radius !== undefined) material.uLightRadius = radius;
}

export interface RevealMaterialOptions {
  /** Wireframe cells across [U, V]. Default [6, 8]. */
  grid?: [number, number];
  /** Defaults to `--reveal-line` (theme-synced). */
  lineColor?: Color;
  /** Defaults to `--hall-wall` (theme-synced). Used when there is no texture. */
  baseColor?: Color;
  opacity?: number;
  /** Haunted ambient brightness, default 0.08. */
  ambient?: number;
  /** Haunted light pool radius (world units), default 1.2. */
  lightRadius?: number;
  /** Override the haunted flag (default: theme store). */
  haunted?: boolean;
  /** Initial `uReveal` (default 0). Use 1 for things that should appear solid immediately. */
  reveal?: number;
}

/**
 * Memoised RevealMaterial for one surface. Static options and theme colours are synced before the
 * next frame; per-frame values (`uReveal`, `uTime`, `uLight`) are yours to set in `useFrame`.
 * The material is disposed on unmount; the texture is not (it belongs to the loader cache).
 */
export function useRevealMaterial(texture: Texture | null | undefined, opts: RevealMaterialOptions = {}): RevealMaterial {
  const material = useMemo(() => createRevealMaterial(), []);
  const colors = useSceneColors();
  const themeHaunted = useIsHaunted();
  const { grid, lineColor, baseColor, opacity = 1, ambient = 0.08, lightRadius = 1.2, haunted = themeHaunted } = opts;
  const gridU = grid?.[0] ?? 6;
  const gridV = grid?.[1] ?? 8;

  const initialReveal = opts.reveal ?? 0;
  useLayoutEffect(() => {
    assignProps(material, { uReveal: initialReveal });
    // Only on mount: afterwards the caller drives uReveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [material]);

  useLayoutEffect(() => {
    assignProps(material, {
      uMap: texture ?? null,
      uHasMap: texture ? 1 : 0,
      uOpacity: opacity,
      uHaunted: haunted ? 1 : 0,
      uAmbient: ambient,
      uLightRadius: lightRadius,
    });
    material.uLineColor.copy(lineColor ?? colors.revealLine);
    material.uBaseColor.copy(baseColor ?? colors.hallWall);
    material.uGrid.set(gridU, gridV);
  }, [material, texture, colors, lineColor, baseColor, opacity, gridU, gridV, haunted, ambient, lightRadius]);

  useLayoutEffect(() => () => material.dispose(), [material]);

  return material;
}
