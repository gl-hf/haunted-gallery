'use client';
/**
 * <Sparkle> — the tiny four-point star that flashes at the top of the subject as a reveal starts
 * (the "sparkle at the model top" stage). Screen-space sized billboard, additive, one draw call.
 *
 * ```tsx
 * const progress = useRevealTimeline({ key });
 * <Sparkle position={[0, 2.4, -6]} progress={progress} />
 * ```
 *
 * Props: `position` (world), `progress` (ref from useRevealTimeline), `size` in CSS px (default 44),
 * `tone` ('reveal' = `--reveal-line`, default; 'fg' = `--fg`). Intensity follows
 * `sparkleIntensity(t)` (a flash over t 0 → 0.14) with a slight spin. Renders nothing under reduced motion.
 */
import { useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, ShaderMaterial, Vector2, type Mesh } from 'three';
import { useReducedMotion } from '@/lib/motion';
import { setUniform } from '@/scene/shell/mutate';
import { useSceneColors } from '@/scene/shell/sceneColors';
import { sparkleIntensity } from './timeline';

export interface SparkleProps {
  position: [number, number, number];
  progress: RefObject<number>;
  size?: number;
  tone?: 'reveal' | 'fg';
}

const vertex = /* glsl */ `
uniform vec2 uResolution;
uniform float uSize;
uniform float uSpin;
varying vec2 vUv;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float c = cos(uSpin), s = sin(uSpin);
  vec2 p = mat2(c, s, -s, c) * position.xy;
  clip.xy += p * uSize * 2.0 / uResolution * clip.w;
  gl_Position = clip;
  vUv = position.xy;
}
`;

const fragment = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying vec2 vUv;
void main() {
  vec2 q = abs(vUv) * 2.0;           // 0 at centre, 1 at the quad edge
  float d = length(q);
  float rays = max(0.0, 1.0 - q.x * q.y * 28.0) * (1.0 - smoothstep(0.0, 1.0, d));
  float core = exp(-d * d * 40.0);
  float a = clamp((rays * 0.9 + core) * uIntensity, 0.0, 1.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor * a, a);
  #include <colorspace_fragment>
}
`;

export function Sparkle(props: SparkleProps) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return <SparkleInner {...props} />;
}

function SparkleInner({ position, progress, size = 44, tone = 'reveal' }: SparkleProps) {
  const meshRef = useRef<Mesh>(null);
  const viewport = useThree((st) => st.size);
  const colors = useSceneColors();

  const geometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  }, []);

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: {
          uColor: { value: new Color() },
          uIntensity: { value: 0 },
          uResolution: { value: new Vector2(1, 1) },
          uSize: { value: size },
          uSpin: { value: 0 },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
      }),
    // size is synced below; the program never needs rebuilding
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    material.uniforms.uColor.value.copy(tone === 'fg' ? colors.fg : colors.revealLine);
    material.uniforms.uResolution.value.set(viewport.width, viewport.height);
    setUniform(material, 'uSize', size);
  }, [material, colors, tone, viewport.width, viewport.height, size]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame(() => {
    const t = progress.current ?? 1;
    const k = sparkleIntensity(t);
    setUniform(material, 'uIntensity', k);
    setUniform(material, 'uSpin', t * 6);
    if (meshRef.current) meshRef.current.visible = k > 0;
  });

  return <mesh ref={meshRef} position={position} geometry={geometry} material={material} frustumCulled={false} renderOrder={10} visible={false} />;
}

export default Sparkle;
