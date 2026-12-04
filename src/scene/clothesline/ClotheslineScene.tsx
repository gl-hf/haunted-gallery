'use client';
/**
 * The clothesline scene (inside <SceneCanvas>): a 1px catenary rope fixed in screen space, black clips
 * and unframed prints that slide along it as the visitor runs the line. The camera moves along x; each
 * print hangs at the rope height of its current screen position, bows back a little toward the screen
 * edges and swings on a damped spring (physics.ts) excited by line motion and the SWAY wind.
 *
 * Frame order: `frameScene` (priority −1) advances the controller and the shared view, then every
 * <Print> and the <Rope> read it (priority 0). Nothing allocates per frame; React state is never set
 * inside the frame loop (store updates are deferred with queueMicrotask).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type RootState, type ThreeEvent } from '@react-three/fiber';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DynamicDrawUsage,
  Line,
  LineBasicMaterial,
  LinearFilter,
  LoadingManager,
  MeshBasicMaterial,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  type Camera,
  type Group,
  type Mesh,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { useBlink } from '@/haunted/useBlink';
import { HauntedScene } from '@/haunted/three/HauntedScene';
import { flashlightState } from '@/haunted/three/flashlightState';
import type { Artwork } from '@/lib/data/types';
import { useReducedMotion } from '@/lib/motion';
import { Lattice } from '@/scene/reveal/Lattice';
import { setRevealLight, updateReveal, useRevealMaterial, type RevealMaterial } from '@/scene/reveal/RevealMaterial';
import { Sparkle } from '@/scene/reveal/Sparkle';
import { smoothstep } from '@/scene/reveal/timeline';
import { useRevealTimeline } from '@/scene/reveal/useRevealTimeline';
import { useAnimating } from '@/scene/shell/frameloop';
import { parseCssColor, useIsHaunted, useSceneColors, type SceneColors } from '@/scene/shell/sceneColors';
import { sound } from '@/sound';
import { useSceneStore } from '@/stores/scene';
import { useThemeStore } from '@/stores/theme';
import {
  ANCHOR_Y,
  ARC,
  CLIP_H,
  CLIP_TOP,
  CLIP_W,
  EDGE_YAW,
  PRINT_DROP,
  REVEAL_PRINT_S,
  ROPE_EXTEND,
  VIEW_H,
  arcZ,
  ghostSpots,
  linePositions,
  printSize,
  printTilt,
  revealTotal,
  ropeHeightAt,
  ropeSpan,
  staggeredProgress,
  type PrintSize,
} from './layout';
import {
  beginDrag,
  clearHover,
  createLine,
  cursorFor,
  endDrag,
  frameLine,
  goTo,
  headingIndex,
  moveDrag,
  setHover,
  stepBy,
  takeCreakChange,
  takeNearestChange,
  wheelLine,
  type LineController,
} from './lineController';
import { useLineStore } from './lineStore';
import { catenaryParam, clamp, ropePoints } from './physics';

export interface ClotheslineSceneProps {
  works: Artwork[];
  /** Restarts the reveal when it changes (series id). */
  revealKey: string;
  onOpen: (work: Artwork) => void;
  onPrefetch?: (work: Artwork) => void;
}

/** Haunted light pool radius (world units) and the brightness outside it. */
const LIGHT_RADIUS = 1.15;
const HAUNTED_AMBIENT = 0.035;
/** Before its texture arrives a print holds in the wireframe stage (solid starts at 0.5). */
const WIRE_HOLD = 0.45;
const ROPE_SEGMENTS = 160;
const SHADOW_SIZE = 64;
/** Blink textures stay out of the preloader's progress. */
const BLINK_MANAGER = new LoadingManager();

// ---------------------------------------------------------------------------------------------
// Mutable runtime shared by the scene's frame callbacks
// ---------------------------------------------------------------------------------------------

interface View {
  halfW: number;
  span: number;
  sag: number;
  /** Catenary parameter including the rope bounce. */
  a: number;
  camX: number;
}

interface SceneRuntime {
  line: LineController;
  view: View;
  /** Linear reveal progress of the whole line (0..1 over revealTotal). */
  reveal: { current: number };
  count: number;
  reduced: boolean;
  /** Visitor has passed the gate (idle wind sway only renders after that). */
  entered: boolean;
  lineColor: Color;
  ropeColor: Color;
  clipColor: Color;
  shadowAlpha: number;
  lattice: Group | null;
  light: HauntedLight;
}

/**
 * Haunted lighting of the prints: the flashlight pool on the print plane (cursor ray ∩ z = 0, smoothed),
 * switched on while HauntedScene's flashlight is mounted (`flashlightState.active`), radius flickering
 * with its battery noise. Prints are dark outside it (`uAmbient`).
 */
interface HauntedLight {
  on: boolean;
  primed: boolean;
  point: Vector3;
  aim: Vector3;
  radius: number;
}

interface Shared {
  plane: PlaneGeometry;
  clipGeometry: BoxGeometry;
  clipMaterial: MeshBasicMaterial;
  shadowTexture: DataTexture;
  shadowMaterial: MeshBasicMaterial;
}

interface PrintRuntime {
  shown: number;
}

function createRuntime(positions: number[], count: number, colors: SceneColors): SceneRuntime {
  const line = createLine(positions);
  const { halfW, span, sag } = ropeSpan(16 / 10);
  return {
    line,
    view: { halfW, span, sag, a: catenaryParam(span, sag), camX: line.state.scroll },
    reveal: { current: 0 },
    count,
    reduced: false,
    entered: false,
    lineColor: colors.muted.clone(),
    ropeColor: colors.rope.clone(),
    clipColor: colors.clip.clone(),
    shadowAlpha: 0,
    lattice: null,
    light: { on: false, primed: false, point: new Vector3(), aim: new Vector3(), radius: LIGHT_RADIUS },
  };
}

function updateLight(light: HauntedLight, state: RootState, delta: number) {
  light.on = flashlightState.active;
  if (!light.on) {
    light.primed = false;
    return;
  }
  const cam = state.camera;
  cam.updateMatrixWorld();
  // Cursor ray → print plane z = 0.
  light.aim.set(state.pointer.x, state.pointer.y, 0.5).unproject(cam).sub(cam.position);
  const dz = light.aim.z;
  if (Math.abs(dz) > 1e-6) light.aim.multiplyScalar(-cam.position.z / dz).add(cam.position);
  else light.aim.copy(cam.position);
  if (!light.primed) {
    light.point.copy(light.aim);
    light.primed = true;
  } else {
    light.point.lerp(light.aim, 1 - Math.exp(-clamp(delta, 0, 1 / 20) * 14));
  }
  light.radius = LIGHT_RADIUS * (0.82 + 0.18 * flashlightState.intensity);
}

function syncRuntime(rt: SceneRuntime, reduced: boolean, entered: boolean, colors: SceneColors, haunted: boolean, shadowAlpha: number) {
  rt.reduced = reduced;
  rt.entered = entered;
  rt.lineColor.copy(haunted ? colors.revealLine : colors.muted);
  rt.ropeColor.copy(colors.rope);
  rt.clipColor.copy(colors.clip);
  rt.shadowAlpha = shadowAlpha;
}

function setLatticeGroup(rt: SceneRuntime, g: Group | null) {
  rt.lattice = g;
}

function updateView(view: View, aspect: number, line: LineController) {
  const { halfW, span, sag } = ropeSpan(aspect);
  if (halfW !== view.halfW || sag + line.rope.angle !== view.sag) {
    view.halfW = halfW;
    view.span = span;
    view.sag = sag + line.rope.angle;
    view.a = catenaryParam(span, view.sag);
  }
  view.camX = line.state.scroll;
}

function placeCamera(camera: Camera, x: number) {
  camera.position.x = x;
}

function updateShared(shared: Shared, rt: SceneRuntime) {
  const p0 = staggeredProgress(rt.reveal.current, 0, Math.max(1, rt.count));
  const solid = smoothstep(0.5, 0.85, p0);
  shared.clipMaterial.color.copy(rt.lineColor).lerp(rt.clipColor, solid);
  shared.shadowMaterial.opacity = rt.shadowAlpha * solid;
}

function frameScene(state: RootState, delta: number, rt: SceneRuntime, shared: Shared) {
  const moving = frameLine(rt.line, delta, { reduced: rt.reduced, sway: useLineStore.getState().sway, now: performance.now() });
  updateView(rt.view, state.size.width / Math.max(1, state.size.height), rt.line);
  placeCamera(state.camera, rt.view.camX);
  if (rt.lattice) rt.lattice.position.x = rt.view.camX;
  updateShared(shared, rt);
  updateLight(rt.light, state, delta);

  const nearest = takeNearestChange(rt.line);
  if (nearest >= 0) queueMicrotask(() => useLineStore.getState().setIndex(nearest));
  const creak = takeCreakChange(rt.line);
  if (creak >= 0) sound.setLayer('line-creak', creak);
  // Behind the preloader / gate only real input keeps frames coming (not the idle wind).
  if (moving && (rt.entered || rt.line.mode !== 'idle')) state.invalidate();
}

function applyCursor(el: HTMLElement, line: LineController) {
  const c = cursorFor(line);
  if (el.style.cursor !== c) el.style.cursor = c;
}

function writeProgress(out: { current: number }, v: number) {
  out.current = v;
}

// ---------------------------------------------------------------------------------------------
// Textures
// ---------------------------------------------------------------------------------------------

function configureTexture(t: Texture, gl: WebGLRenderer) {
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy());
}

/**
 * Loads one texture (DefaultLoadingManager unless `manager` is given, so the preloader tracks thumbs),
 * owned by the caller: disposed on unmount / URL change. `null` until loaded or when loading failed.
 */
function useOwnedTexture(url: string | null, manager?: LoadingManager): Texture | null {
  const gl = useThree((st) => st.gl);
  const [loaded, setLoaded] = useState<{ url: string; tex: Texture } | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    let owned: Texture | null = null;
    new TextureLoader(manager).load(
      url,
      (t) => {
        configureTexture(t, gl);
        if (!alive) {
          t.dispose();
          return;
        }
        owned = t;
        setLoaded({ url, tex: t });
      },
      undefined,
      () => {
        // Missing image: the print keeps its wireframe stage (spec: error handling).
      },
    );
    return () => {
      alive = false;
      owned?.dispose();
    };
  }, [url, gl, manager]);
  return loaded && loaded.url === url ? loaded.tex : null;
}

/** Soft rectangular alpha falloff (white RGB) for the drop shadow; no colour literals involved. */
function createShadowTexture(): DataTexture {
  const n = SHADOW_SIZE;
  const data = new Uint8Array(n * n * 4);
  const edge = (u: number) => smoothstep(0, 0.32, u) * smoothstep(0, 0.32, 1 - u);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(255 * edge((x + 0.5) / n) * edge((y + 0.5) / n));
    }
  }
  const tex = new DataTexture(data, n, n, RGBAFormat);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Colour + alpha of the `--shadow-pop` token (`0 12px 30px rgba(…)`); theme is the cache key. */
function readShadow(theme: string): { color: Color; alpha: number } {
  void theme;
  const raw = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--shadow-pop');
  const match = /rgba?\([^)]*\)|#[0-9a-f]{3,8}\b/i.exec(raw);
  const parsed = match ? parseCssColor(match[0]) : null;
  return parsed ? { color: parsed.color, alpha: parsed.alpha } : { color: new Color(0, 0, 0), alpha: 0 };
}

function createShared(): Shared {
  const clipGeometry = new BoxGeometry(CLIP_W, CLIP_H, 0.02);
  clipGeometry.translate(0, -CLIP_H / 2, 0); // origin at the clip top: scale.y grows it down from the rope
  const shadowTexture = createShadowTexture();
  return {
    plane: new PlaneGeometry(1, 1),
    clipGeometry,
    clipMaterial: new MeshBasicMaterial({ toneMapped: false }),
    shadowTexture,
    shadowMaterial: new MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }),
  };
}

function disposeShared(s: Shared) {
  s.plane.dispose();
  s.clipGeometry.dispose();
  s.clipMaterial.dispose();
  s.shadowTexture.dispose();
  s.shadowMaterial.dispose();
}

// ---------------------------------------------------------------------------------------------
// Scene
// ---------------------------------------------------------------------------------------------

export function ClotheslineScene({ works, revealKey, onOpen, onPrefetch }: ClotheslineSceneProps) {
  const reduced = useReducedMotion();
  const haunted = useIsHaunted();
  const theme = useThemeStore((st) => st.theme);
  const entered = useSceneStore((st) => st.phase === 'entered');
  const sway = useLineStore((st) => st.sway);
  const colors = useSceneColors();
  const gl = useThree((st) => st.gl);
  const size = useThree((st) => st.size);
  const invalidate = useThree((st) => st.invalidate);

  const [sizes] = useState<PrintSize[]>(() => works.map((w) => printSize(w.width, w.height)));
  const [positions] = useState(() => linePositions(sizes));
  const [rt] = useState(() => createRuntime(positions, works.length, colors));
  const [shared] = useState(createShared);
  useEffect(() => () => disposeShared(shared), [shared]);

  const shadow = useMemo(() => readShadow(theme), [theme]);
  useLayoutEffect(() => {
    syncRuntime(rt, reduced, entered, colors, haunted, Math.min(0.35, shadow.alpha * 1.6));
    shared.shadowMaterial.color.copy(shadow.color);
    invalidate();
  }, [rt, shared, reduced, entered, colors, haunted, shadow, invalidate]);

  // Ambient wind keeps the canvas rendering while SWAY > 0 (springs never fully settle).
  useAnimating(entered && !reduced && sway > 0);

  useLineInput(rt, gl.domElement, works, onOpen, invalidate);

  useFrame((state, delta) => frameScene(state, delta, rt, shared), -1);

  const aspect = size.width / Math.max(1, size.height);
  const spots = useMemo(() => {
    const { span, sag } = ropeSpan(aspect);
    return ghostSpots(positions, sizes, span, catenaryParam(span, sag));
  }, [positions, sizes, aspect]);
  const sparkle = useMemo<[number, number, number]>(() => {
    const { span, sag } = ropeSpan(aspect);
    return [positions[0] ?? 0, ropeHeightAt(0, span, catenaryParam(span, sag)) - PRINT_DROP, 0.05];
  }, [positions, aspect]);
  const total = revealTotal(works.length);

  return (
    <>
      {entered ? <RevealDriver revealKey={revealKey} total={total} out={rt.reveal} /> : null}
      <group ref={(g) => setLatticeGroup(rt, g)} position={[rt.view.camX, -0.2, -9]}>
        <Lattice radius={7.5} innerRadius={3.2} height={8} count={64} labels={20} seed={23} progress={rt.reveal} fadeNear={12} fadeFar={36} />
      </group>
      <Sparkle position={sparkle} progress={rt.reveal} size={40} />
      <Rope rt={rt} />
      {works.map((w, i) => (
        <Print
          key={w.id}
          index={i}
          work={w}
          size={sizes[i]}
          x={positions[i]}
          tilt={printTilt(i)}
          rt={rt}
          shared={shared}
          haunted={haunted}
          lineColor={haunted ? colors.revealLine : colors.muted}
          onOpen={onOpen}
          onPrefetch={onPrefetch}
        />
      ))}
      <HauntedScene location="clothesline" spots={spots} />
    </>
  );
}

/** Starts the line's reveal timeline (mounted once the visitor has entered) and mirrors it into `out`. */
function RevealDriver({ revealKey, total, out }: { revealKey: string; total: number; out: { current: number } }) {
  const progress = useRevealTimeline({ key: revealKey, duration: total });
  useFrame(() => writeProgress(out, progress.current ?? 1));
  return null;
}

// ---------------------------------------------------------------------------------------------
// Input: drag (pointer capture), wheel, keyboard, overlay requests
// ---------------------------------------------------------------------------------------------

function useLineInput(rt: SceneRuntime, el: HTMLCanvasElement, works: Artwork[], onOpen: (w: Artwork) => void, invalidate: () => void) {
  const line = rt.line;

  useEffect(() => {
    applyCursor(el, line);
    const pxToWorld = () => VIEW_H / Math.max(1, el.clientHeight);
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      beginDrag(line, e.pointerId, e.clientX, e.clientY, e.timeStamp);
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // synthetic events without an active pointer
      }
      applyCursor(el, line);
      invalidate();
    };
    const move = (e: PointerEvent) => {
      if (line.mode !== 'drag') return;
      moveDrag(line, e.pointerId, e.clientX, e.clientY, e.timeStamp, pxToWorld());
      applyCursor(el, line);
      invalidate();
    };
    const up = (e: PointerEvent) => {
      if (line.mode !== 'drag') return;
      endDrag(line, e.pointerId, e.timeStamp, rt.reduced);
      if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
      applyCursor(el, line);
      invalidate();
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom stays with the browser
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1;
      e.preventDefault();
      wheelLine(line, d * unit, pxToWorld(), e.timeStamp, rt.reduced);
      invalidate();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('lostpointercapture', up);
      el.removeEventListener('wheel', wheel);
      sound.setLayer('line-creak', 0);
    };
  }, [el, line, rt, invalidate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = e.target;
      const free = t === null || t === document.body || t === document.documentElement || t === el;
      if (!free || !works.length) return;
      const n = works.length;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        if (e.key === 'ArrowRight') stepBy(line, 1, rt.reduced);
        else if (e.key === 'ArrowLeft') stepBy(line, -1, rt.reduced);
        else goTo(line, e.key === 'Home' ? 0 : n - 1, rt.reduced);
        sound.play('ui-short');
        invalidate();
      } else if (e.key === 'Enter') {
        const i = headingIndex(line);
        if (i >= 0) {
          e.preventDefault();
          onOpen(works[i]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [el, line, rt, works, onOpen, invalidate]);

  // Overlay links: focusing a work runs the line to it.
  useEffect(
    () =>
      useLineStore.subscribe((st, prev) => {
        if (st.request && st.request !== prev.request) {
          goTo(line, st.request.index, rt.reduced);
          invalidate();
        }
      }),
    [line, rt, invalidate],
  );
}

// ---------------------------------------------------------------------------------------------
// Rope
// ---------------------------------------------------------------------------------------------

interface RopeObject {
  object: Line;
  geometry: BufferGeometry;
  material: LineBasicMaterial;
  positions: Float32Array;
  attr: BufferAttribute;
  lastA: number;
  lastSpan: number;
}

function createRope(): RopeObject {
  const positions = new Float32Array((ROPE_SEGMENTS + 1) * 3);
  const geometry = new BufferGeometry();
  const attr = new BufferAttribute(positions, 3);
  attr.setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', attr);
  const material = new LineBasicMaterial({ toneMapped: false });
  const object = new Line(geometry, material);
  object.frustumCulled = false;
  object.userData.hauntedIgnore = true;
  object.raycast = () => {}; // never a pointer / flashlight target
  return { object, geometry, material, positions, attr, lastA: Number.NaN, lastSpan: Number.NaN };
}

function frameRope(rope: RopeObject, rt: SceneRuntime) {
  const v = rt.view;
  if (v.a !== rope.lastA || v.span !== rope.lastSpan) {
    ropePoints(rope.positions, ROPE_SEGMENTS, v.span, v.a, v.span * ROPE_EXTEND, ARC);
    rope.attr.needsUpdate = true;
    rope.lastA = v.a;
    rope.lastSpan = v.span;
  }
  rope.object.position.set(v.camX, ANCHOR_Y, 0);
  // Draw in from the centre outward with the first print's reveal; colour settles to --rope.
  const p0 = staggeredProgress(rt.reveal.current, 0, Math.max(1, rt.count));
  const mask = smoothstep(0, 0.35, p0);
  const total = ROPE_SEGMENTS + 1;
  const half = Math.ceil((total / 2) * mask);
  const mid = Math.floor(total / 2);
  const start = Math.max(0, mid - half);
  rope.geometry.setDrawRange(start, Math.min(total - start, half * 2 + 1));
  rope.object.visible = mask > 0;
  rope.material.color.copy(rt.lineColor).lerp(rt.ropeColor, smoothstep(0.5, 0.85, p0));
}

function Rope({ rt }: { rt: SceneRuntime }) {
  const [rope] = useState(createRope);
  useEffect(
    () => () => {
      rope.geometry.dispose();
      rope.material.dispose();
    },
    [rope],
  );
  useFrame(() => frameRope(rope, rt));
  return <primitive object={rope.object} />;
}

// ---------------------------------------------------------------------------------------------
// Print
// ---------------------------------------------------------------------------------------------

interface PrintProps {
  index: number;
  work: Artwork;
  size: PrintSize;
  x: number;
  tilt: number;
  rt: SceneRuntime;
  shared: Shared;
  haunted: boolean;
  /** Wireframe / flash colour (theme-dependent). */
  lineColor: Color;
  onOpen: (work: Artwork) => void;
  onPrefetch?: (work: Artwork) => void;
}

function framePrint(
  pivot: Group,
  clip: Mesh,
  material: RevealMaterial,
  pr: PrintRuntime,
  hasMap: boolean,
  rt: SceneRuntime,
  i: number,
  x: number,
  tilt: number,
  state: RootState,
  delta: number,
) {
  const v = rt.view;
  const target = staggeredProgress(rt.reveal.current, i, rt.count);
  if (!hasMap) pr.shown = Math.min(target, WIRE_HOLD);
  else if (rt.reduced || target <= pr.shown) pr.shown = target;
  else {
    // Tracks the timeline; a texture that arrived late catches up at reveal speed.
    pr.shown = Math.min(target, pr.shown + clamp(delta, 0, 1 / 20) / REVEAL_PRINT_S);
    if (pr.shown < target) state.invalidate();
  }

  const p = pr.shown;
  pivot.visible = p > 0;
  if (p <= 0) return;
  const rel = x - v.camX;
  pivot.position.set(x, ropeHeightAt(rel, v.span, v.a), arcZ(rel));
  const edge = clamp(rel / v.halfW, -1.6, 1.6);
  pivot.rotation.set(0, -EDGE_YAW * edge, tilt + (rt.line.springs[i]?.angle ?? 0));
  clip.scale.y = Math.max(1e-3, smoothstep(0, 0.3, p));
  updateReveal(material, p, state.clock.elapsedTime);
  setRevealLight(material, rt.light.on ? rt.light.point : null, rt.light.radius);
}

function Print({ index, work, size, x, tilt, rt, shared, haunted, lineColor, onOpen, onPrefetch }: PrintProps) {
  const gl = useThree((st) => st.gl);
  const invalidate = useThree((st) => st.invalidate);
  const thumb = useOwnedTexture(work.thumbUrl);
  const blinking = useBlink(haunted, work.id, work.blinkUrl);
  const blinkTex = useOwnedTexture(haunted && work.blinkUrl ? work.blinkUrl : null, BLINK_MANAGER);
  const map = blinking && blinkTex ? blinkTex : thumb;
  const portrait = size.h >= size.w;
  const material = useRevealMaterial(map, {
    grid: portrait ? [4, 5] : [5, 4],
    lineColor,
    ambient: HAUNTED_AMBIENT,
    lightRadius: LIGHT_RADIUS,
  });
  const [pr] = useState<PrintRuntime>(() => ({ shown: 0 }));
  const pivot = useRef<Group>(null);
  const clip = useRef<Mesh>(null);
  const hasMap = thumb !== null;

  useEffect(() => invalidate(), [map, invalidate]);

  useFrame((state, delta) => {
    if (pivot.current && clip.current) framePrint(pivot.current, clip.current, material, pr, hasMap, rt, index, x, tilt, state, delta);
  });

  const top = -PRINT_DROP - size.h / 2;
  return (
    <group ref={pivot} visible={false}>
      <mesh ref={clip} geometry={shared.clipGeometry} material={shared.clipMaterial} position={[0, CLIP_TOP, 0.012]} userData={{ hauntedIgnore: true }} renderOrder={2} />
      <mesh
        geometry={shared.plane}
        material={shared.shadowMaterial}
        position={[0.035, top - 0.05, -0.04]}
        scale={[size.w * 1.16, size.h * 1.12, 1]}
        userData={{ hauntedIgnore: true }}
        raycast={noRaycast}
        renderOrder={0}
      />
      <mesh
        geometry={shared.plane}
        material={material}
        position={[0, top, 0]}
        scale={[size.w, size.h, 1]}
        renderOrder={1}
        onPointerOver={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHover(rt.line, index);
          applyCursor(gl.domElement, rt.line);
          if (rt.line.mode !== 'drag') sound.play(haunted ? 'creak' : 'ui-short');
          onPrefetch?.(work);
        }}
        onPointerOut={() => {
          clearHover(rt.line, index);
          applyCursor(gl.domElement, rt.line);
        }}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (rt.line.drag.moved || pr.shown < 0.5) return;
          onOpen(work);
        }}
      />
    </group>
  );
}

function noRaycast() {}

export default ClotheslineScene;
