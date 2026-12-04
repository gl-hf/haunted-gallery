'use client';
/**
 * <Lattice> — the "construction" lattice: thin isometric line motifs (cube corners,
 * zig-zags, triangles) around the subject, drawn outward with the reveal, plus ~24 tiny
 * two-digit labels that count up and fade out with the lines.
 *
 * ```tsx
 * const progress = useRevealTimeline({ key });
 * <Lattice radius={9} height={6} count={70} progress={progress} />
 * ```
 *
 * Props: `radius`, `height` (cylindrical shell centred on the group origin, y = 0 middle),
 * `count` motifs, `progress` (ref from useRevealTimeline), optional `innerRadius`, `cell`,
 * `labels` (default 24), `seed`, `tone` ('lattice' = `--lattice` colour/alpha, default;
 * 'reveal' = `--reveal-line`, for dark/grey backdrops), `fadeNear`/`fadeFar` (view-depth fade),
 * plus group props (`position`, `rotation`, ...).
 *
 * Cost: 2 draw calls (one LineSegments, one instanced quad mesh for the labels using a 10-glyph
 * digit atlas drawn once with the page's mono font). All animation runs in the vertex shaders
 * from two uniforms; no per-frame allocations. Phases (timeline.ts): lines grow with
 * `latticeGrowth` (t 0.1 → 0.5) and fade with `latticeFade` (t 0.75 → 1); the group is hidden
 * when invisible. Renders nothing under reduced motion.
 */
import { useEffect, useMemo, useRef, type ComponentProps, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  ShaderMaterial,
  Vector2,
  type Group,
} from 'three';
import { useReducedMotion } from '@/lib/motion';
import { assignProps, setUniform, setUniforms } from '@/scene/shell/mutate';
import { useSceneColors } from '@/scene/shell/sceneColors';
import { createDigitAtlasCanvas, drawDigitAtlas } from './digitAtlas';
import { buildLattice } from './latticeMath';
import { latticeFade, latticeGrowth } from './timeline';

export interface LatticeProps extends Omit<ComponentProps<'group'>, 'children' | 'ref'> {
  radius: number;
  height: number;
  count: number;
  progress: RefObject<number>;
  innerRadius?: number;
  cell?: number;
  labels?: number;
  seed?: number;
  tone?: 'lattice' | 'reveal';
  fadeNear?: number;
  fadeFar?: number;
}

const lineVertex = /* glsl */ `
attribute vec3 aStart;
attribute float aDelay;
uniform float uGrow;
varying float vDepth;
void main() {
  // keep in sync with segmentGrowth() in latticeMath.ts
  float g = clamp((uGrow - aDelay * 0.7) / 0.3, 0.0, 1.0);
  vec4 mv = modelViewMatrix * vec4(mix(aStart, position, g), 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const lineFragment = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uFade;
uniform float uNear;
uniform float uFar;
varying float vDepth;
void main() {
  float a = uOpacity * uFade * (1.0 - smoothstep(uNear, uFar, vDepth));
  if (a < 0.003) discard;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

const labelVertex = /* glsl */ `
attribute vec3 iPos;
attribute float iBase;
attribute float iSpan;
attribute float iDelay;
attribute float iSide;
uniform float uGrow;
uniform vec2 uResolution;
uniform float uSize;
uniform float uNear;
uniform float uFar;
varying vec2 vUv;
varying float vDigit;
varying float vAlpha;
void main() {
  // keep in sync with labelValue() in latticeMath.ts
  float value = mod(floor(iBase + iSpan * uGrow), 100.0);
  vDigit = iSide < 0.5 ? floor(value / 10.0) : mod(value, 10.0);
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  vec4 clip = projectionMatrix * mv;
  vec2 cellPx = vec2(uSize * 0.62, uSize);
  // two glyphs side by side, offset up-right of the vertex by a few pixels
  vec2 px = vec2((position.x + iSide) * cellPx.x, position.y * cellPx.y) + vec2(3.0 + cellPx.x * 0.5, 3.0 + cellPx.y * 0.5);
  clip.xy += px * 2.0 / uResolution * clip.w;
  gl_Position = clip;
  vUv = position.xy + 0.5;
  float appear = step(iDelay * 0.7 + 0.12, uGrow);
  vAlpha = appear * (1.0 - smoothstep(uNear, uFar, -mv.z));
}
`;

const labelFragment = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uFade;
varying vec2 vUv;
varying float vDigit;
varying float vAlpha;
void main() {
  float a = texture2D(uAtlas, vec2((vDigit + vUv.x) / 10.0, vUv.y)).a * vAlpha * uOpacity * uFade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor, a);
  #include <colorspace_fragment>
}
`;

export function Lattice(props: LatticeProps) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return <LatticeInner {...props} />;
}

function LatticeInner({ radius, height, count, progress, innerRadius, cell, labels = 24, seed = 7, tone = 'lattice', fadeNear, fadeFar, ...group }: LatticeProps) {
  const groupRef = useRef<Group>(null);
  const size = useThree((st) => st.size);
  const invalidate = useThree((st) => st.invalidate);
  const colors = useSceneColors();

  const data = useMemo(() => buildLattice({ radius, height, count, innerRadius, cell, labels, seed }), [radius, height, count, innerRadius, cell, labels, seed]);

  const lineGeometry = useMemo(() => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(data.positions, 3));
    g.setAttribute('aStart', new BufferAttribute(data.starts, 3));
    g.setAttribute('aDelay', new BufferAttribute(data.delays, 1));
    g.computeBoundingSphere();
    return g;
  }, [data]);

  const labelGeometry = useMemo(() => {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const n = data.labels.length * 2;
    const pos = new Float32Array(n * 3);
    const base = new Float32Array(n);
    const span = new Float32Array(n);
    const delay = new Float32Array(n);
    const side = new Float32Array(n);
    data.labels.forEach((l, i) => {
      for (let k = 0; k < 2; k++) {
        const j = i * 2 + k;
        pos.set(l.position, j * 3);
        base[j] = l.base;
        span[j] = l.span;
        delay[j] = l.delay;
        side[j] = k;
      }
    });
    g.setAttribute('iPos', new InstancedBufferAttribute(pos, 3));
    g.setAttribute('iBase', new InstancedBufferAttribute(base, 1));
    g.setAttribute('iSpan', new InstancedBufferAttribute(span, 1));
    g.setAttribute('iDelay', new InstancedBufferAttribute(delay, 1));
    g.setAttribute('iSide', new InstancedBufferAttribute(side, 1));
    g.instanceCount = n;
    return g;
  }, [data]);

  const atlas = useMemo(() => {
    const tex = new CanvasTexture(createDigitAtlasCanvas());
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.generateMipmaps = false;
    return tex;
  }, []);

  // Redraw once web fonts are ready (the mono font may still be loading on first mount).
  useEffect(() => {
    let alive = true;
    document.fonts?.ready.then(() => {
      if (!alive) return;
      if (drawDigitAtlas(atlas.image as HTMLCanvasElement)) {
        assignProps(atlas, { needsUpdate: true });
        invalidate();
      }
    });
    return () => {
      alive = false;
    };
  }, [atlas, invalidate]);

  const near = fadeNear ?? radius * 0.25;
  const far = fadeFar ?? radius * 2;

  const lineMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: lineVertex,
        fragmentShader: lineFragment,
        uniforms: {
          uGrow: { value: 0 },
          uFade: { value: 1 },
          uColor: { value: new Color() },
          uOpacity: { value: 1 },
          uNear: { value: 1 },
          uFar: { value: 10 },
        },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  const labelMaterial = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: labelVertex,
        fragmentShader: labelFragment,
        uniforms: {
          uAtlas: { value: atlas },
          uGrow: { value: 0 },
          uFade: { value: 1 },
          uColor: { value: new Color() },
          uOpacity: { value: 1 },
          uResolution: { value: new Vector2(1, 1) },
          uSize: { value: 10 },
          uNear: { value: 1 },
          uFar: { value: 10 },
        },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [atlas],
  );

  // Static uniforms (theme, size, fade range): outside the frame loop.
  useEffect(() => {
    const color = tone === 'reveal' ? colors.revealLine : colors.lattice;
    const opacity = tone === 'reveal' ? colors.opacity.revealLine * 0.85 : colors.opacity.lattice;
    for (const m of [lineMaterial, labelMaterial]) {
      m.uniforms.uColor.value.copy(color);
      setUniforms(m, { uNear: near, uFar: far });
    }
    setUniform(lineMaterial, 'uOpacity', opacity);
    // labels read a touch stronger than the lines (they are tiny)
    setUniform(labelMaterial, 'uOpacity', Math.min(1, opacity * 1.6));
    labelMaterial.uniforms.uResolution.value.set(size.width, size.height);
    invalidate();
  }, [tone, colors, near, far, size.width, size.height, lineMaterial, labelMaterial, invalidate]);

  useEffect(
    () => () => {
      lineGeometry.dispose();
      labelGeometry.dispose();
    },
    [lineGeometry, labelGeometry],
  );
  useEffect(
    () => () => {
      lineMaterial.dispose();
      labelMaterial.dispose();
      atlas.dispose();
    },
    [lineMaterial, labelMaterial, atlas],
  );

  useFrame(() => {
    const t = progress.current ?? 1;
    const grow = latticeGrowth(t);
    const fade = latticeFade(t);
    setUniform(lineMaterial, 'uGrow', grow);
    setUniform(lineMaterial, 'uFade', fade);
    setUniform(labelMaterial, 'uGrow', grow);
    setUniform(labelMaterial, 'uFade', fade);
    if (groupRef.current) groupRef.current.visible = grow > 0 && fade > 0;
  });

  return (
    <group ref={groupRef} {...group}>
      <lineSegments geometry={lineGeometry} material={lineMaterial} frustumCulled={false} renderOrder={2} />
      {data.labels.length > 0 ? <mesh geometry={labelGeometry} material={labelMaterial} frustumCulled={false} renderOrder={3} /> : null}
    </group>
  );
}

export default Lattice;
