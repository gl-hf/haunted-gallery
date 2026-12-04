'use client';
/**
 * The curved gallery hall, rendered inside `<SceneCanvas>` (see HallExperience).
 *
 * Draw calls: wall, floor, ceiling, all niches (one merged mesh), all placards (one atlas mesh),
 * one per painting, plus the reveal lattice (2) and sparkle (1) while revealing, and the haunted
 * extras (ghosts, dust). Every surface uses RevealMaterial (one shader program) with shading baked
 * into small generated textures, so the reveal and the haunted flashlight pool apply to the
 * whole room. Nothing allocates per frame; the scene invalidates the demand frame loop only while
 * the camera, a hover lift or a late texture reveal is still moving.
 */
import { Component, Suspense, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCursor, useTexture } from '@react-three/drei';
import { CircleGeometry, Color, CylinderGeometry, PlaneGeometry, SRGBColorSpace, TorusGeometry, Vector3, type Group, type Mesh, type Texture } from 'three';
import type { SeriesWithWorks } from '@/lib/data/types';
import { HauntedScene } from '@/haunted/three/HauntedScene';
import { flashlightState } from '@/haunted/three/flashlightState';
import { useBlink } from '@/haunted/useBlink';
import { Lattice } from '@/scene/reveal/Lattice';
import { setRevealLight, updateReveal, useRevealMaterial, type RevealMaterial } from '@/scene/reveal/RevealMaterial';
import { Sparkle } from '@/scene/reveal/Sparkle';
import { clampDelta, smoothstep } from '@/scene/reveal/timeline';
import { useRevealTimeline } from '@/scene/reveal/useRevealTimeline';
import { assignProps } from '@/scene/shell/mutate';
import { parseCssColor, useSceneColors } from '@/scene/shell/sceneColors';
import { useSceneStore } from '@/stores/scene';
import { backdropLive } from '@/stores/backdrop';
import { sound } from '@/sound';
import { markReported, setPointer, startPush, stepRig, type HallRig } from './controls';
import { buildNicheGeometry, buildPlacardGeometry } from './geometry';
import {
  FOCUS,
  WALK,
  angleToSeriesIndex,
  applyParallax,
  damp,
  easeInOut,
  ghostSpots,
  nearestItem,
  staggeredProgress,
  wrapAngle,
  writeFocusPose,
  writeWalkPose,
  type HallItem,
  type HallLayout,
  type HallWork,
  type RevealSchedule,
} from './layout';
import {
  applyBackdrop,
  applyCamera,
  createPlacardMaterial,
  disableRaycast,
  noRaycast,
  placePainting,
  restoreBackdrop,
  setDoubleSided,
  toBufferGeometry,
  updatePlacards,
} from './materials';
import { canvasTexture, createPlacardCanvas, createRoomTextures, disposeRoomTextures, drawPlacards, placardFonts, readPageFonts } from './textures';

/** Mutable number boxes shared by the reveal driver and every surface (RefObject-compatible). */
export interface RevealBoxes {
  global: { current: number };
  room: { current: number };
}

export interface HallSceneApi {
  /** Painting clicked (look closer, or open when already focused). */
  select: (index: number) => void;
  /** Empty wall / floor / ceiling clicked. */
  roomClick: () => void;
  /** Facing series / painting changed (called outside the frame loop). */
  report: (seriesIndex: number, facingIndex: number) => void;
  registerInvalidate: (fn: (() => void) | null) => void;
}

export interface HallSceneProps {
  layout: HallLayout;
  works: HallWork[];
  series: SeriesWithWorks[];
  rig: HallRig;
  reveal: RevealBoxes;
  schedule: RevealSchedule;
  /** Painting that faces the camera when the reveal starts (sparkle position). */
  startIndex: number;
  reduced: boolean;
  haunted: boolean;
  api: HallSceneApi;
}

/** Painting held in the wireframe stage until its texture arrives. */
const WIRE_HOLD = 0.32;
/** Seconds for a late texture to finish its reveal from the wire stage. */
const LATE_REVEAL_S = 1.4;
const HOVER_LIFT = 0.06;
const HOVER_SCALE = 0.02;
const CREAK_GAP_MS = 400;
let lastCreak = 0;

const lightPoint = () => (flashlightState.active ? flashlightState.point : null);
/** = revealPhases(t).solid without allocating (keep in sync with timeline.ts). */
const solidAt = (t: number) => smoothstep(0.5, 0.85, t);

function configureTexture(tex: Texture | Texture[]) {
  for (const t of Array.isArray(tex) ? tex : [tex]) {
    if (t.colorSpace !== SRGBColorSpace || t.anisotropy !== 4) {
      assignProps(t, { colorSpace: SRGBColorSpace, anisotropy: 4, generateMipmaps: true, needsUpdate: true });
    }
  }
}

/** Memoised: the overlay's counter updates must not re-render the whole scene graph. */
export const HallScene = memo(function HallScene({ layout, works, series, rig, reveal, schedule, startIndex, reduced, haunted, api }: HallSceneProps) {
  const entered = useSceneStore((s) => s.phase === 'entered');
  const [revealDone, setRevealDone] = useState(false);
  const [hovered, setHovered] = useState(-1);
  useCursor(hovered >= 0);
  const spots = useMemo(() => ghostSpots(layout), [layout]);
  const sparkleAt = useMemo<[number, number, number]>(() => {
    const it = layout.items[startIndex];
    if (!it) return [0, WALK.lookHeight, -layout.radius];
    return [it.position[0] + it.normal[0] * 0.12, it.position[1] + it.height / 2 + 0.12, it.position[2] + it.normal[2] * 0.12];
  }, [layout, startIndex]);

  const onOver = (i: number) => {
    if (rig.dragging) return;
    setHovered(i);
    if (haunted) {
      const now = performance.now();
      if (now - lastCreak >= CREAK_GAP_MS) {
        lastCreak = now;
        sound.play('creak');
      }
    } else sound.play('ui-short');
  };
  const onOut = (i: number) => setHovered((h) => (h === i ? -1 : h));

  return (
    <>
      <InvalidateBridge register={api.registerInvalidate} />
      <CameraRig layout={layout} rig={rig} report={api.report} />
      {entered ? <RevealDriver reveal={reveal} schedule={schedule} rig={rig} onDone={() => setRevealDone(true)} /> : null}
      <Backdrop reveal={reveal} />
      <Room layout={layout} reveal={reveal} schedule={schedule} haunted={haunted} reduced={reduced} onClick={api.roomClick} />
      <Placards layout={layout} works={works} series={series} reveal={reveal} schedule={schedule} haunted={haunted} />
      {layout.items.map((item, i) => (
        <Painting
          key={item.artworkId}
          item={item}
          thumbUrl={works[i]?.artwork.thumbUrl ?? ''}
          blinkUrl={works[i]?.artwork.blinkUrl ?? null}
          delay={schedule.items[i] ?? 0}
          schedule={schedule}
          reveal={reveal}
          hovered={hovered === i}
          haunted={haunted}
          reduced={reduced}
          onOver={onOver}
          onOut={onOut}
          onSelect={api.select}
        />
      ))}
      {entered && !revealDone && !reduced ? (
        <RevealDecor radius={layout.radius} height={layout.wallHeight} progress={reveal.room} sparkleAt={sparkleAt} />
      ) : null}
      <HauntedScene location="hall" spots={spots} />
    </>
  );
});

function InvalidateBridge({ register }: { register: HallSceneApi['registerInvalidate'] }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    register(invalidate);
    return () => register(null);
  }, [register, invalidate]);
  return null;
}

// ---------------------------------------------------------------------------------------------
// Camera

function CameraRig({ layout, rig, report }: { layout: HallLayout; rig: HallRig; report: HallSceneApi['report'] }) {
  const v = useMemo(
    () => ({
      walkPos: new Vector3(),
      walkTarget: new Vector3(),
      focusPos: new Vector3(),
      focusTarget: new Vector3(),
      pos: new Vector3(),
      target: new Vector3(),
    }),
    [],
  );

  useFrame((state, delta) => {
    const pointer = useSceneStore.getState().pointer;
    setPointer(rig, pointer.x, pointer.y);
    const moving = stepRig(rig, clampDelta(delta));
    writeWalkPose(rig.yaw, layout.radius, rig.push, v.walkPos, v.walkTarget);
    const item = layout.items[rig.focusFrom];
    const c = item ? easeInOut(rig.closer) : 0;
    if (item && c > 0) {
      writeFocusPose(item, state.size.width / Math.max(1, state.size.height), v.focusPos, v.focusTarget);
      v.pos.lerpVectors(v.walkPos, v.focusPos, c);
      v.target.lerpVectors(v.walkTarget, v.focusTarget, c);
    } else {
      v.pos.copy(v.walkPos);
      v.target.copy(v.walkTarget);
    }
    // pointer parallax: swing the look target a little (less when looking closer)
    const dist = v.pos.distanceTo(v.target) * (1 - 0.7 * c);
    applyParallax(v.target, rig.yaw, rig.lookX, rig.lookY, dist);
    applyCamera(state.camera, v.pos, v.target, WALK.fov + (FOCUS.fov - WALK.fov) * c);
    // Panorama offset for the page backdrop (turns, wrapped 0..1). Plain mutation: no allocation, no setState.
    const turns = rig.yaw / (Math.PI * 2);
    backdropLive.pan = turns - Math.floor(turns);

    const heading = wrapAngle(rig.targetYaw);
    const seriesIndex = angleToSeriesIndex(heading, layout.seriesArcs);
    const facing = rig.focusIndex >= 0 ? rig.focusIndex : nearestItem(heading, layout.items);
    if (markReported(rig, seriesIndex, facing)) queueMicrotask(() => report(seriesIndex, facing));
    if (moving) state.invalidate();
  });
  return null;
}

// ---------------------------------------------------------------------------------------------
// Reveal

function RevealDriver({ reveal, schedule, rig, onDone }: { reveal: RevealBoxes; schedule: RevealSchedule; rig: HallRig; onDone: () => void }) {
  // Fixed for this mount: a live data update must not restart the reveal.
  const [total] = useState(schedule.total);
  const progress = useRevealTimeline({ duration: total, key: 'hall' });
  const done = useRef(false);
  useFrame(() => {
    const p = progress.current ?? 1;
    writeReveal(reveal, p, schedule);
    if (p >= 0.75) startPush(rig);
    if (p >= 1 && !done.current) {
      done.current = true;
      queueMicrotask(onDone);
    }
  });
  return null;
}

function writeReveal(reveal: RevealBoxes, p: number, schedule: RevealSchedule) {
  reveal.global.current = p;
  reveal.room.current = staggeredProgress(p, schedule.total, schedule.room, schedule.duration);
}

/** Lattice + sparkle; decorative, so they never catch the pointer or the flashlight. */
function RevealDecor({ radius, height, progress, sparkleAt }: { radius: number; height: number; progress: { current: number }; sparkleAt: [number, number, number] }) {
  const group = useRef<Group>(null);
  useEffect(() => disableRaycast(group.current));
  return (
    <group ref={group}>
      <Lattice
        radius={radius * 0.92}
        innerRadius={radius * 0.6}
        height={height * 1.15}
        count={120}
        progress={progress}
        tone="reveal"
        position={[0, height / 2, 0]}
        fadeNear={4}
        fadeFar={radius * 2.6}
        seed={11}
      />
      <Sparkle position={sparkleAt} progress={progress} size={48} />
    </group>
  );
}

/** Reveal backdrop: the room materialises out of the preloader colour, then hands back to the theme colours. */
function Backdrop({ reveal, transparent = true }: { reveal: RevealBoxes; transparent?: boolean }) {
  const scene = useThree((s) => s.scene);
  const colors = useSceneColors();
  const from = useMemo(() => {
    const raw = typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue('--preloader-bg');
    return parseCssColor(raw)?.color ?? colors.bg.clone();
  }, [colors]);
  const color = useMemo(() => new Color(), []);
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    const k = solidAt(reveal.room.current);
    if (transparent) {
      // Open roof: the canvas stays transparent (the page backdrop shows above the walls); only the fog fades.
      const fog = scene.fog as { color?: Color } | null;
      if (k >= 1) {
        fog?.color?.copy(colors.hallFog);
        done.current = true;
        return;
      }
      fog?.color?.lerpColors(from, colors.hallFog, k);
      return;
    }
    if (k >= 1) {
      restoreBackdrop(scene, colors.bg, colors.hallFog);
      done.current = true;
      return;
    }
    applyBackdrop(scene, color, from, colors.bg, from, colors.hallFog, k);
  });
  return null;
}

// ---------------------------------------------------------------------------------------------
// Room

function Room({
  layout,
  reveal,
  schedule,
  haunted,
  reduced,
  onClick,
}: {
  layout: HallLayout;
  reveal: RevealBoxes;
  schedule: RevealSchedule;
  haunted: boolean;
  reduced: boolean;
  onClick: () => void;
}) {
  const colors = useSceneColors();
  const R = layout.radius;
  const H = layout.wallHeight;
  // Wall + niches take the 15 % scene tint (hallWallTinted); the textures regenerate once per theme/scene change.
  const textures = useMemo(() => createRoomTextures({ ...colors, hallWall: colors.hallWallTinted }, haunted), [colors, haunted]);
  useEffect(() => () => disposeRoomTextures(textures), [textures]);

  const corniceRef = useRef<Mesh>(null);
  const start = reduced ? 1 : 0;
  const wall = useRevealMaterial(textures.wall, { grid: [Math.round((Math.PI * 2 * R) / 1.25), 6], ambient: 0.03, lightRadius: 2.8, reveal: start });
  const floor = useRevealMaterial(textures.floor, { grid: [16, 16], ambient: 0.02, lightRadius: 2.6, reveal: start });
  const ceiling = useRevealMaterial(textures.ceiling, { grid: [14, 14], ambient: 0.02, lightRadius: 2.6, reveal: start });
  const niches = useRevealMaterial(textures.niche, { grid: [3, 9], ambient: 0.035, lightRadius: 2.4, reveal: start });

  const geo = useMemo(
    () => ({
      wall: new CylinderGeometry(R, R, H, 160, 1, true),
      floor: new CircleGeometry(R, 128),
      ceiling: new CircleGeometry(R, 128),
      cornice: new TorusGeometry(R - 0.03, 0.035, 6, 160),
      niches: toBufferGeometry(buildNicheGeometry(layout)),
    }),
    [R, H, layout],
  );
  useEffect(
    () => () => {
      geo.wall.dispose();
      geo.floor.dispose();
      geo.ceiling.dispose();
      geo.cornice.dispose();
      geo.niches.dispose();
    },
    [geo],
  );
  useLayoutEffect(() => {
    for (const m of [wall, floor, ceiling, niches]) setDoubleSided(m);
  }, [wall, floor, ceiling, niches]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const room = reveal.room.current;
    const nicheP = staggeredProgress(reveal.global.current, schedule.total, schedule.niches, schedule.duration);
    updateReveal(wall, room, t);
    updateReveal(floor, room, t);
    updateReveal(ceiling, room, t);
    updateReveal(niches, nicheP, t);
    // The cornice is a plain material: show it once the walls have turned solid.
    if (corniceRef.current) corniceRef.current.visible = room >= 0.6;
    if (haunted) {
      const p = lightPoint();
      setRevealLight(wall, p);
      setRevealLight(floor, p);
      setRevealLight(ceiling, p);
      setRevealLight(niches, p);
    }
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    onClick();
  };

  return (
    <group onClick={click}>
      <mesh geometry={geo.wall} material={wall} position={[0, H / 2, 0]} renderOrder={0} />
      <mesh geometry={geo.floor} material={floor} rotation={[-Math.PI / 2, 0, 0]} renderOrder={0} />
      {/* Open roof: no ceiling mesh (the page backdrop shows above the walls); a thin cornice caps the wall top. */}
      <mesh ref={corniceRef} geometry={geo.cornice} position={[0, H, 0]} rotation={[Math.PI / 2, 0, 0]} renderOrder={0} raycast={noRaycast} visible={reduced}>
        <meshBasicMaterial color={colors.muted} toneMapped={false} />
      </mesh>
      {/* Not raycast: the wall right behind catches clicks and the flashlight (saves ~5k triangle tests per ray). */}
      <mesh geometry={geo.niches} material={niches} renderOrder={1} raycast={noRaycast} />
    </group>
  );
}

// ---------------------------------------------------------------------------------------------
// Placards: one atlas texture, one mesh

function Placards({
  layout,
  works,
  series,
  reveal,
  schedule,
  haunted,
}: {
  layout: HallLayout;
  works: HallWork[];
  series: SeriesWithWorks[];
  reveal: RevealBoxes;
  schedule: RevealSchedule;
  haunted: boolean;
}) {
  const colors = useSceneColors();
  const invalidate = useThree((s) => s.invalidate);
  const geometry = useMemo(() => toBufferGeometry(buildPlacardGeometry(layout)), [layout]);
  const count = layout.items.length;
  const canvas = useMemo(() => createPlacardCanvas(count), [count]);
  const texture = useMemo(() => canvasTexture(canvas), [canvas]);
  const material = useMemo(() => createPlacardMaterial(texture), [texture]);
  const entries = useMemo(
    () => works.map((w) => ({ author: w.artwork.author, title: w.artwork.title, series: series[w.seriesIndex]?.title ?? '' })),
    [works, series],
  );

  useEffect(() => {
    let alive = true;
    const fonts = readPageFonts();
    const draw = () => {
      drawPlacards(canvas, entries, colors, fonts);
      assignProps(texture, { needsUpdate: true });
      invalidate();
    };
    draw();
    // Web fonts used only on canvas may not be loaded yet: load them, then redraw once.
    const f = placardFonts(fonts);
    if (document.fonts?.load) {
      Promise.all([document.fonts.load(f.author), document.fonts.load(f.title), document.fonts.load(f.series)])
        .then(() => alive && draw())
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [canvas, entries, colors, texture, invalidate]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(
    () => () => {
      material.dispose();
      texture.dispose();
    },
    [material, texture],
  );

  useFrame(() => {
    const p = staggeredProgress(reveal.global.current, schedule.total, schedule.niches + 0.4, schedule.duration);
    updatePlacards(material, solidAt(p), haunted, haunted ? lightPoint() : null);
  });

  return count ? <mesh geometry={geometry} material={material} renderOrder={3} /> : null;
}

// ---------------------------------------------------------------------------------------------
// Paintings

const plane = new PlaneGeometry(1, 1);

interface PaintingProps {
  item: HallItem;
  thumbUrl: string;
  blinkUrl: string | null;
  delay: number;
  schedule: RevealSchedule;
  reveal: RevealBoxes;
  hovered: boolean;
  haunted: boolean;
  reduced: boolean;
  onOver: (index: number) => void;
  onOut: (index: number) => void;
  onSelect: (index: number) => void;
}

class TextureBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.warn('[hall] texture failed to load; keeping the wireframe painting.', error, info.componentStack);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function Painting(props: PaintingProps) {
  const fallback = <PaintingBody {...props} texture={null} />;
  if (!props.thumbUrl) return fallback;
  return (
    <TextureBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <TexturedPainting {...props} />
      </Suspense>
    </TextureBoundary>
  );
}

function TexturedPainting(props: PaintingProps) {
  const texture = useTexture(props.thumbUrl, configureTexture);
  useLayoutEffect(() => configureTexture(texture), [texture]);
  // The loader cache keeps the image; three re-uploads on the next use after dispose.
  useEffect(() => () => texture.dispose(), [texture]);
  return <PaintingBody {...props} texture={texture} />;
}

function PaintingBody({ item, texture, blinkUrl, delay, schedule, reveal, hovered, haunted, reduced, onOver, onOut, onSelect }: PaintingProps & { texture: Texture | null }) {
  const group = useRef<Group>(null);
  const mesh = useRef<Mesh>(null);
  const landscape = item.width >= item.height;
  const material = useRevealMaterial(texture, { grid: landscape ? [6, 5] : [5, 6], ambient: 0.05, lightRadius: 1.9, reveal: reduced ? 1 : 0 });
  const anim = useRef({ lift: 0, mountedAt: -1 });

  useFrame((state, delta) => {
    const g = group.current;
    const m = mesh.current;
    if (!g || !m) return;
    const t = state.clock.elapsedTime;
    const a = anim.current;
    let shown = staggeredProgress(reveal.global.current, schedule.total, delay, schedule.duration);
    let settling = false;
    if (!texture) shown = Math.min(shown, WIRE_HOLD);
    else if (!reduced) {
      if (a.mountedAt < 0) a.mountedAt = t;
      const cap = WIRE_HOLD + (t - a.mountedAt) / LATE_REVEAL_S;
      if (cap < shown) {
        shown = cap;
        settling = true;
      }
    }
    updateReveal(material, shown, t);
    if (haunted) setRevealLight(material, lightPoint());

    const target = hovered && !reduced ? 1 : 0;
    a.lift = reduced ? target : damp(a.lift, target, 12, clampDelta(delta));
    if (Math.abs(a.lift - target) < 1e-3) a.lift = target;
    else settling = true;
    placePainting(g, m, item.position, item.normal, a.lift * HOVER_LIFT, item.width, item.height, 1 + a.lift * HOVER_SCALE);
    if (settling) state.invalidate();
  });

  return (
    <group ref={group} position={item.position} rotation={[0, item.rotationY, 0]}>
      <mesh
        ref={mesh}
        geometry={plane}
        material={material}
        scale={[item.width, item.height, 1]}
        renderOrder={2}
        dispose={null}
        onPointerOver={(e) => {
          e.stopPropagation();
          onOver(item.index);
        }}
        onPointerOut={() => onOut(item.index)}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta > 6) return;
          onSelect(item.index);
        }}
      />
      {haunted && texture && blinkUrl ? (
        <TextureBoundary fallback={null}>
          <Suspense fallback={null}>
            <BlinkSwap material={material} base={texture} url={blinkUrl} seed={item.artworkId} />
          </Suspense>
        </TextureBoundary>
      ) : null}
    </group>
  );
}

/** Haunted: swaps the portrait to its eyes-closed variant while `useBlink` says so. */
function BlinkSwap({ material, base, url, seed }: { material: RevealMaterial; base: Texture; url: string; seed: string }) {
  const blinkTexture = useTexture(url, configureTexture);
  // Mounted only in the haunted theme; useBlink re-checks the theme itself.
  const blinking = useBlink(true, seed, url);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => configureTexture(blinkTexture), [blinkTexture]);
  useLayoutEffect(() => {
    assignProps(material, { uMap: blinking ? blinkTexture : base });
    invalidate();
    return () => {
      assignProps(material, { uMap: base });
      invalidate();
    };
  }, [blinking, blinkTexture, base, material, invalidate]);
  useEffect(() => () => blinkTexture.dispose(), [blinkTexture]);
  return null;
}

export default HallScene;
