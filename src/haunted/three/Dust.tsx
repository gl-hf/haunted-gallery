'use client';
/**
 * ~400 dust motes drifting around the viewer, one Points draw call. Motion runs entirely in the vertex shader
 * (uTime); motes inside the flashlight cone light up. Not raycastable. Skipped under reduced motion.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial, Vector3 } from 'three';
import { mulberry32 } from '../random';
import { setUniform } from '@/scene/shell/mutate';
import { flashlightState } from './flashlightState';
import { tokenColor } from './tokenColor';

const COUNT = 400;
const BOX = new Vector3(14, 5, 14);

const vertexShader = /* glsl */ `
uniform float uTime;
uniform vec3 uBoxSize;
uniform vec3 uLightOrigin;
uniform vec3 uLightPoint;
uniform float uLightOn;
uniform float uSize;
attribute float aSeed;
varying float vLit;
varying float vAlpha;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.13 + aSeed * 6.2831) * 0.35;
  p.y += uTime * 0.035 * (0.4 + fract(aSeed * 7.31));
  p.z += cos(uTime * 0.11 + aSeed * 4.13) * 0.35;
  p = mod(p, uBoxSize);
  vec3 wp = (modelMatrix * vec4(p, 1.0)).xyz;
  vec3 axis = uLightPoint - uLightOrigin;
  float len = max(length(axis), 0.001);
  vec3 dir = axis / len;
  vec3 rel = wp - uLightOrigin;
  float along = dot(rel, dir);
  float d = length(rel - dir * clamp(along, 0.0, len * 1.5));
  float cone = 0.05 + max(along, 0.0) * 0.33;
  vLit = uLightOn * smoothstep(cone, cone * 0.2, d) * step(0.0, along);
  vAlpha = 0.35 + 0.65 * fract(aSeed * 3.71);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = uSize * (0.5 + fract(aSeed * 13.7)) / max(-mv.z, 0.1);
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 uColor;
varying float vLit;
varying float vAlpha;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r);
  float glow = 0.05 + vLit * 0.95;
  gl_FragColor = vec4(uColor * glow, a * vAlpha * glow);
}
`;

function updateDust(material: ShaderMaterial, time: number) {
  const u = material.uniforms;
  u.uTime.value = time;
  (u.uLightOrigin.value as Vector3).copy(flashlightState.origin);
  (u.uLightPoint.value as Vector3).copy(flashlightState.point);
  u.uLightOn.value = flashlightState.active ? flashlightState.intensity : 0;
}

export function Dust() {
  const camera = useThree((s) => s.camera);
  const dpr = useThree((s) => s.viewport.dpr);

  const geometry = useMemo(() => {
    const rand = mulberry32(0xd057);
    const pos = new Float32Array(COUNT * 3);
    const seed = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      pos[i * 3] = rand() * BOX.x;
      pos[i * 3 + 1] = rand() * BOX.y;
      pos[i * 3 + 2] = rand() * BOX.z;
      seed[i] = rand();
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    return g;
  }, []);

  // Box of motes around the camera position at mount (large enough for the walk round).
  const origin = useMemo<[number, number, number]>(
    () => [camera.position.x - BOX.x / 2, camera.position.y - BOX.y * 0.55, camera.position.z - BOX.z / 2],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const material = useMemo(() => {
    return new ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uBoxSize: { value: BOX.clone() },
        uLightOrigin: { value: new Vector3() },
        uLightPoint: { value: new Vector3(0, 0, -1) },
        uLightOn: { value: 0 },
        uSize: { value: 36 * dpr },
        uColor: { value: tokenColor('--dust') },
      },
    });
    // dpr is applied by the effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setUniform(material, 'uSize', 36 * dpr);
  }, [material, dpr]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => updateDust(material, state.clock.elapsedTime));

  return (
    <points
      geometry={geometry}
      material={material}
      position={origin}
      frustumCulled={false}
      raycast={() => null}
      userData={{ hauntedIgnore: true }}
    />
  );
}
