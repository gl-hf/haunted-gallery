'use client';
/**
 * One catchable 3D ghost: a single plane mesh (1 draw call) with the shared ghost CanvasTexture.
 * It peeks out from behind a painting edge along `spot.side`, giggles, flees (slides away across the wall and
 * fades) when the cursor comes within 140px on screen, and poofs when clicked. Behaviour = pure machine.
 * Reduced motion: no sliding or fleeing movement, slow fades in place. While visible it registers a keyboard
 * catch button (peekRegistry).
 *
 * All per-frame mutation lives in module-level functions operating on a runtime object, so components never
 * mutate hook values during render (React Compiler lint) and frames allocate nothing.
 */
import { useCursor } from '@react-three/drei';
import { useFrame, type RootState, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Camera,
  type CanvasTexture,
  type Intersection,
  type PlaneGeometry,
  type Raycaster,
} from 'three';
import { sound } from '@/sound';
import { useGhostStore } from '@/stores/ghosts';
import type { GhostSpot } from '../contracts';
import { usePeekRegistry } from '../ghosts/peekRegistry';
import { initialGhostState, isCatchable, stepInto, type GhostConfig, type GhostContext, type GhostState } from '../ghosts/machine';
import type { GhostId } from '../ghosts/registry';
import { fleeVelocity, type Vec2 } from '../ghosts/steering';
import { seededRandom } from '../random';
import { flashlightState } from './flashlightState';

export const GHOST_SIZE = 0.42;
const SLIDE = 0.25;
const APPEAR_S = 0.45;
const APPEAR_REDUCED_S = 0.8;
const FLEE_SPEED = 1.3; // world units / s along the wall
const POOF_S = 0.45;
const GIGGLE_GAP_MS = 2500;
const UP = new Vector3(0, 1, 0);

let lastGiggle = 0;

/** Host-level coordination: at most one ghost of a scene is visible at a time. */
export interface GhostHost {
  showing: string | null;
}

interface Runtime {
  id: GhostId;
  host: GhostHost;
  rand: () => number;
  ctx: GhostContext;
  state: GhostState;
  prev: GhostState['phase'];
  spot: number;
  appear: number;
  poof: number;
  done: boolean;
  flee: Vec2;
  vel: Vec2;
  g: Vec2;
  c: Vec2;
  base: Vector3;
  normal: Vector3;
  right: Vector3;
  slide: Vector3;
  quat: Quaternion;
  lean: number;
  pointerSeen: boolean;
  lastPointerX: number;
  lastPointerY: number;
  v: Vector3;
  w: Vector3;
  look: Vector3;
  /** phase change to report outside the frame: 'show' | 'hide' | null */
  pending: 'show' | 'hide' | null;
}

function createRuntime(id: GhostId, host: GhostHost, config: GhostConfig, reduced: boolean): Runtime {
  const rand = seededRandom(`ghost3d:${id}`);
  const ctx: GhostContext = { rand, reducedMotion: reduced, config };
  return {
    id,
    host,
    rand,
    ctx,
    state: initialGhostState(ctx, false),
    prev: 'hidden',
    spot: -1,
    appear: 0,
    poof: 0,
    done: false,
    flee: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    g: { x: 0, y: 0 },
    c: { x: 0, y: 0 },
    base: new Vector3(),
    normal: new Vector3(0, 0, 1),
    right: new Vector3(1, 0, 0),
    slide: new Vector3(1, 0, 0),
    quat: new Quaternion(),
    lean: 0,
    pointerSeen: false,
    lastPointerX: 0,
    lastPointerY: 0,
    v: new Vector3(),
    w: new Vector3(),
    look: new Vector3(),
    pending: null,
  };
}

function syncRuntime(rt: Runtime, reduced: boolean, config: GhostConfig) {
  rt.ctx.reducedMotion = reduced;
  rt.ctx.config = config;
}

function releaseHost(rt: Runtime) {
  if (rt.host.showing === rt.id) rt.host.showing = null;
}

function spotOnScreen(rt: Runtime, spot: GhostSpot, camera: Camera): boolean {
  const p = spot.position;
  rt.v.set(p[0], p[1], p[2]).project(camera);
  return rt.v.z > -1 && rt.v.z < 1 && Math.abs(rt.v.x) < 0.82 && Math.abs(rt.v.y) < 0.8;
}

/** Picks an on-screen spot with the ghost's RNG; -1 when none is visible. */
function pickSpot(rt: Runtime, spots: GhostSpot[], camera: Camera): number {
  let visible = 0;
  for (let i = 0; i < spots.length; i++) if (spotOnScreen(rt, spots[i], camera)) visible++;
  if (!visible) return -1;
  let k = Math.floor(rt.rand() * visible) % visible;
  for (let i = 0; i < spots.length; i++) {
    if (!spotOnScreen(rt, spots[i], camera)) continue;
    if (k-- === 0) return i;
  }
  return -1;
}

function adoptSpot(rt: Runtime, m: Mesh, spots: GhostSpot[], i: number) {
  const sp = spots[i];
  rt.spot = i;
  rt.base.set(sp.position[0], sp.position[1], sp.position[2]);
  rt.normal.set(sp.normal[0], sp.normal[1], sp.normal[2]).normalize();
  // viewer's right when facing the wall: cross(-normal, up)
  rt.right.copy(rt.normal).negate().cross(UP);
  if (rt.right.lengthSq() < 1e-6) rt.right.set(1, 0, 0);
  rt.right.normalize();
  if (sp.side === 'top') rt.slide.copy(UP);
  else rt.slide.copy(rt.right).multiplyScalar(sp.side === 'left' ? -1 : 1);
  rt.lean = sp.side === 'left' ? 0.22 : sp.side === 'right' ? -0.22 : 0;
  rt.look.copy(rt.base).add(rt.normal);
  m.position.copy(rt.base);
  m.lookAt(rt.look);
  rt.quat.copy(m.quaternion);
  rt.flee.x = 0;
  rt.flee.y = 0;
}

function hideMesh(m: Mesh, material: MeshBasicMaterial) {
  m.visible = false;
  material.opacity = 0;
}

function catchRuntime(rt: Runtime): boolean {
  if (!isCatchable(rt.state)) return false;
  stepInto(rt.state, rt.state, { type: 'click' }, rt.ctx);
  rt.poof = 0.0001;
  return true;
}

/** One frame of ghost behaviour + rendering. */
function frameGhost(rt: Runtime, m: Mesh, material: MeshBasicMaterial, spots: GhostSpot[], state: RootState, delta: number) {
  if (rt.done) return;
  const dt = Math.min(delta, 0.05);
  const red = rt.ctx.reducedMotion;
  const camera = state.camera;

  if (rt.state.phase === 'caught') {
    rt.poof += dt / POOF_S;
    const k = Math.min(1, rt.poof);
    m.scale.setScalar(red ? 1 : 1 + 0.8 * k);
    material.opacity = 1 - k;
    material.color.setScalar(1 + 1.6 * k);
    if (!red) m.rotateZ(dt * 3);
    if (k >= 1) {
      hideMesh(m, material);
      rt.done = true;
      releaseHost(rt);
    }
    return;
  }

  const blocked = rt.host.showing !== null && rt.host.showing !== rt.id;
  if (rt.state.phase === 'hidden' && rt.state.elapsed >= rt.state.wait) {
    const i = blocked ? -1 : pickSpot(rt, spots, camera);
    stepInto(rt.state, rt.state, { type: 'visible', visible: i >= 0 }, rt.ctx);
    if (i >= 0 && rt.spot !== i) adoptSpot(rt, m, spots, i);
  }
  stepInto(rt.state, rt.state, { type: 'tick', dt: dt * 1000, blocked }, rt.ctx);
  const phase = rt.state.phase;

  if (phase !== rt.prev) {
    if (phase === 'peek') {
      rt.host.showing = rt.id;
      rt.appear = 0;
      if (rt.spot < 0) adoptSpot(rt, m, spots, 0);
      const now = performance.now();
      if (now - lastGiggle > GIGGLE_GAP_MS) {
        lastGiggle = now;
        sound.play('giggle', { rate: 0.9 + rt.rand() * 0.3 });
      }
      rt.pending = 'show';
    } else if (phase === 'hidden') {
      if (rt.prev === 'flee') rt.appear = 0; // already faded out: no slide-back
      rt.spot = -1;
      rt.pending = 'hide';
    }
    rt.prev = phase;
  }

  // appear: slide out (or fade in place under reduced motion)
  const target = phase === 'peek' ? 1 : phase === 'flee' ? rt.appear : 0;
  const rate = dt / (red ? APPEAR_REDUCED_S : APPEAR_S);
  rt.appear = target > rt.appear ? Math.min(target, rt.appear + rate) : Math.max(target, rt.appear - rate);
  if (phase === 'hidden' && rt.appear <= 0.001) {
    releaseHost(rt);
    hideMesh(m, material);
    return;
  }
  m.visible = true;

  // cursor distance on screen -> flee
  const size = state.size;
  if (state.pointer.x !== rt.lastPointerX || state.pointer.y !== rt.lastPointerY) {
    rt.pointerSeen = true;
    rt.lastPointerX = state.pointer.x;
    rt.lastPointerY = state.pointer.y;
  }
  if (phase === 'peek' && rt.pointerSeen) {
    rt.w.copy(m.position).project(camera);
    const dx = (rt.w.x - state.pointer.x) * 0.5 * size.width;
    const dy = (rt.w.y - state.pointer.y) * 0.5 * size.height;
    stepInto(rt.state, rt.state, { type: 'pointer', distance: Math.hypot(dx, dy) }, rt.ctx);
  }

  let opacity = red ? rt.appear : Math.min(1, rt.appear * 1.6);
  if (rt.state.phase === 'flee') {
    const cfg = rt.ctx.config;
    const dur = cfg ? (red ? cfg.fleeMsReduced : cfg.fleeMs) : 700;
    const k = Math.min(1, rt.state.elapsed / dur);
    opacity *= 1 - k;
    if (!red) {
      // steer across the wall plane away from the beam point
      rt.v.copy(m.position).sub(rt.base);
      rt.g.x = rt.v.dot(rt.right);
      rt.g.y = rt.v.y;
      rt.v.copy(flashlightState.point).sub(rt.base);
      rt.c.x = rt.v.dot(rt.right);
      rt.c.y = rt.v.y;
      fleeVelocity(rt.g, rt.c, FLEE_SPEED, rt.vel);
      rt.flee.x += rt.vel.x * dt;
      rt.flee.y += rt.vel.y * dt;
    }
  }

  const slideAmt = red ? SLIDE * 0.5 : SLIDE * (easeOut(rt.appear) - 0.5);
  const bob = red || rt.ctx.config?.stay ? 0 : Math.sin(state.clock.elapsedTime * 2.3) * 0.012;
  m.position
    .copy(rt.base)
    .addScaledVector(rt.slide, slideAmt)
    .addScaledVector(rt.right, rt.flee.x)
    .addScaledVector(UP, rt.flee.y + bob)
    .addScaledVector(rt.normal, 0.01);
  m.quaternion.copy(rt.quat);
  m.rotateZ(rt.lean * (red ? 1 : easeOut(rt.appear)));
  m.scale.setScalar(1);
  material.opacity = opacity;
}

function takePending(rt: Runtime): 'show' | 'hide' | null {
  const p = rt.pending;
  rt.pending = null;
  return p;
}

function easeOut(t: number) {
  return 1 - (1 - t) * (1 - t);
}

interface Props {
  id: GhostId;
  spots: GhostSpot[];
  host: GhostHost;
  geometry: PlaneGeometry;
  texture: CanvasTexture;
  config: GhostConfig;
  reduced: boolean;
}

export function Ghost3D({ id, spots, host, geometry, texture, config, reduced }: Props) {
  const mesh = useRef<Mesh>(null);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);

  const material = useMemo(
    () => new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }),
    [texture],
  );
  useEffect(() => () => material.dispose(), [material]);

  const [rt] = useState(() => createRuntime(id, host, config, reduced));
  useEffect(() => syncRuntime(rt, reduced, config), [rt, reduced, config]);

  const register = usePeekRegistry((s) => s.register);
  const unregister = usePeekRegistry((s) => s.unregister);

  const doCatch = useCallback(() => {
    if (!catchRuntime(rt)) return;
    unregister(id);
    setHovered(false);
    useGhostStore.getState().catchGhost(id);
  }, [id, rt, unregister]);

  useEffect(() => {
    if (mesh.current) hideMesh(mesh.current, material);
  }, [material]);

  useEffect(
    () => () => {
      unregister(id);
      releaseHost(rt);
    },
    [id, rt, unregister],
  );

  // Registry updates happen outside the frame callback (no store writes inside useFrame).
  useEffect(() => {
    const t = setInterval(() => {
      const p = takePending(rt);
      if (p === 'show' && isCatchable(rt.state)) register(id, doCatch);
      else if (p === 'hide') unregister(id);
    }, 150);
    return () => clearInterval(t);
  }, [rt, id, register, unregister, doCatch]);

  useFrame((state, delta) => {
    if (mesh.current) frameGhost(rt, mesh.current, material, spots, state, delta);
  });

  const raycast = useCallback(
    (raycaster: Raycaster, intersects: Intersection[]) => {
      const m = mesh.current;
      if (!m || !m.visible || !isCatchable(rt.state)) return;
      Mesh.prototype.raycast.call(m, raycaster, intersects);
    },
    [rt],
  );

  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      material={material}
      renderOrder={5}
      userData={{ hauntedIgnore: true }}
      raycast={raycast}
      onPointerOver={(e: ThreeEvent<PointerEvent>) => {
        e.stopPropagation();
        setHovered(true);
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        if (!isCatchable(rt.state)) return;
        e.stopPropagation();
        doCatch();
      }}
    />
  );
}
