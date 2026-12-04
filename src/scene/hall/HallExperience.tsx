'use client';
/**
 * HallExperience — the 3D curved gallery hall on `/` (GALLERY view) with its DOM overlay.
 * CONTRACT: named + default export, props `{ series: SeriesWithWorks[] }`. Loaded with
 * `next/dynamic({ ssr: false })` inside `<WebGLBoundary>` (see SceneGalleries).
 *
 * Input: wheel / trackpad and drag (pointer, touch) walk round; ← / → next / previous painting,
 * PageUp / PageDown previous / next series, Enter looks closer then opens, Escape steps back.
 * Clicking a painting looks closer, clicking it again opens `/artwork/<slug>`; clicking the wall,
 * scrolling or dragging steps back. `?focus=<slug>` starts in front of that painting.
 * Reduced motion: no flights, push, lattice or inertia; camera changes cut behind a 200 ms fade.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useRouter } from 'next/navigation';
import type { SeriesWithWorks } from '@/lib/data/types';
import { prefersReducedMotion, useReducedMotion } from '@/lib/motion';
import { REVEAL_DEFAULT_DURATION } from '@/scene/reveal/timeline';
import { useAnimating } from '@/scene/shell/frameloop';
import { SceneCanvas, useIsHaunted } from '@/scene/shell/SceneCanvas';
import { sound } from '@/sound';
import { useSceneStore } from '@/stores/scene';
import { backdropLive, useBackdropStore } from '@/stores/backdrop';
import {
  createRig,
  keyAction,
  markReported,
  setDragging as setRigDragging,
  setFocus,
  setReduced,
  setTargetYaw,
  stepSeriesYaw,
  unfocus,
  walkBy,
} from './controls';
import { HallOverlay, type HallOverlayWork } from './HallOverlay';
import { HallScene, type HallSceneApi, type RevealBoxes } from './HallScene';
import {
  WALK,
  angleToSeriesIndex,
  hallWorks,
  layoutHall,
  nearestItem,
  revealSchedule,
  scrollDeltaToAngle,
  wrapAngle,
  type HallLayout,
} from './layout';
import s from './HallExperience.module.css';

/** Radians turned by dragging across the full stage width. */
const DRAG_TURN = 2.4;
/** Pointer travel (px) before a press becomes a drag (R3F click handlers ignore e.delta > 6 too). */
const DRAG_THRESHOLD = 6;
const HAUNTED_FOG: [number, number] = [2, 17];
const LIGHT_FOG: [number, number] = [11, 38];
const CAMERA = { fov: WALK.fov, near: 0.1, far: 120, position: [0, WALK.eye, 0] as [number, number, number] };

function initialSetup(layout: HallLayout) {
  const reduced = prefersReducedMotion();
  const slug = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('focus');
  const focus = slug ? layout.items.findIndex((it) => it.slug === slug) : -1;
  const firstArc = layout.seriesArcs[0];
  const start = focus >= 0 ? focus : firstArc ? nearestItem(firstArc.center, layout.items) : -1;
  const yaw = start >= 0 ? layout.items[start].angle : 0;
  const settled = focus >= 0 || reduced;
  const rig = createRig(yaw, { focusIndex: focus, push: settled ? 1 : 0, reduced });
  const schedule = revealSchedule(layout.items, yaw, REVEAL_DEFAULT_DURATION);
  const r = reduced ? 1 : 0;
  const reveal: RevealBoxes = { global: { current: r }, room: { current: r } };
  return { rig, schedule, reveal, start, focus };
}

function fadeIn(el: HTMLElement | null) {
  el?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
}

const FORM_TARGET = 'a, button, input, textarea, select, [contenteditable="true"], [role="dialog"] *';

/** Keys go to the hall when nothing else has focus (body), or the hall wrapper itself does. */
function isHallKeyTarget(target: EventTarget | null, root: HTMLElement | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target === document.body || target === document.documentElement || target === root) return true;
  return Boolean(root?.contains(target)) && !target.closest(FORM_TARGET);
}

export function HallExperience({ series }: { series: SeriesWithWorks[] }) {
  const router = useRouter();
  const layout = useMemo(() => layoutHall(series), [series]);
  const works = useMemo(() => hallWorks(series), [series]);
  const reduced = useReducedMotion();
  const haunted = useIsHaunted();
  const focusedId = useSceneStore((st) => st.focusedArtworkId);
  const activeSeriesIndex = useSceneStore((st) => st.activeSeriesIndex);
  const [setup] = useState(() => initialSetup(layout));
  const [facing, setFacing] = useState(setup.start);
  const [dragging, setDragging] = useState(false);
  useAnimating(dragging);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const invalidateRef = useRef<(() => void) | null>(null);
  const dragCleanup = useRef<(() => void) | null>(null);

  const report = useCallback((seriesIndex: number, facingIndex: number) => {
    const store = useSceneStore.getState();
    if (seriesIndex >= 0 && store.activeSeriesIndex !== seriesIndex) store.setActiveSeriesIndex(seriesIndex);
    setFacing(facingIndex);
  }, []);
  const registerInvalidate = useCallback((fn: (() => void) | null) => {
    invalidateRef.current = fn;
  }, []);

  const actions = useMemo(() => {
    const rig = setup.rig;
    const kick = () => invalidateRef.current?.();
    const cut = () => {
      if (rig.reduced) fadeIn(canvasRef.current);
    };
    const sync = () => {
      const heading = wrapAngle(rig.targetYaw);
      const seriesIndex = angleToSeriesIndex(heading, layout.seriesArcs);
      const facingIndex = rig.focusIndex >= 0 ? rig.focusIndex : nearestItem(heading, layout.items);
      if (markReported(rig, seriesIndex, facingIndex)) report(seriesIndex, facingIndex);
    };
    const leave = (): boolean => {
      if (rig.focusIndex < 0) return false;
      unfocus(rig);
      useSceneStore.getState().setFocusedArtworkId(null);
      sound.play('leave');
      return true;
    };
    const focus = (index: number) => {
      const item = layout.items[index];
      if (!item || rig.focusIndex === index) return;
      setFocus(rig, index, layout);
      useSceneStore.getState().setFocusedArtworkId(item.artworkId);
      sound.play('click');
      router.prefetch(`/artwork/${item.slug}`);
      cut();
      sync();
      kick();
    };
    const open = (index: number) => {
      const item = layout.items[index];
      if (!item) return;
      sound.play('enter');
      router.push(`/artwork/${item.slug}`);
    };
    const turnTo = (yaw: number) => {
      leave();
      setTargetYaw(rig, yaw);
      cut();
      sync();
      kick();
    };
    return {
      focus,
      open,
      turnTo,
      select: (index: number) => (rig.focusIndex === index ? open(index) : focus(index)),
      unfocus: () => {
        if (!leave()) return;
        cut();
        sync();
        kick();
      },
      walk: (delta: number) => {
        leave();
        walkBy(rig, delta);
        sync();
        kick();
      },
      stepSeries: (dir: -1 | 1) => {
        const yaw = stepSeriesYaw(rig.targetYaw, dir, layout);
        if (yaw !== null) turnTo(yaw);
      },
    };
  }, [layout, report, router, setup]);

  const canvasProps = useMemo(() => ({ onPointerMissed: actions.unfocus }), [actions]);
  const api = useMemo<HallSceneApi>(
    () => ({ select: actions.select, roomClick: actions.unfocus, report, registerInvalidate }),
    [actions, report, registerInvalidate],
  );

  // Initial store state; clear the focus (and the music duck) when leaving the page.
  useEffect(() => {
    const store = useSceneStore.getState();
    const heading = wrapAngle(setup.rig.targetYaw);
    const seriesIndex = angleToSeriesIndex(heading, layout.seriesArcs);
    if (seriesIndex >= 0) store.setActiveSeriesIndex(seriesIndex);
    const item = layout.items[setup.focus];
    store.setFocusedArtworkId(item ? item.artworkId : null);
    return () => useSceneStore.getState().setFocusedArtworkId(null);
    // Mount-only: later layouts report through the rig.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The page backdrop (sky / landscape) shows above the open-roof hall while it is mounted.
  useEffect(() => {
    useBackdropStore.getState().setVisible(true);
    return () => {
      useBackdropStore.getState().setVisible(false);
      backdropLive.pan = 0;
    };
  }, []);

  useEffect(() => {
    setReduced(setup.rig, reduced);
    invalidateRef.current?.();
  }, [reduced, setup]);

  // Keyboard walking (window-level so it works without clicking first; never steals form keys).
  useEffect(() => {
    const rig = setup.rig;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (!isHallKeyTarget(e.target, rootRef.current)) return;
      const action = keyAction(e.key, { yaw: rig.targetYaw, focusIndex: rig.focusIndex }, layout);
      if (!action) return;
      e.preventDefault();
      if (action.type === 'walk') actions.turnTo(action.yaw);
      else if (action.type === 'focus') actions.focus(action.index);
      else if (action.type === 'open') actions.open(action.index);
      else actions.unfocus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions, layout, setup]);

  // Wheel / trackpad walking.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
      if (d) actions.walk(scrollDeltaToAngle(d, layout.totalArc));
    };
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => el.removeEventListener('wheel', onWheel);
  }, [actions, layout]);

  useEffect(() => () => dragCleanup.current?.(), []);

  // Drag (mouse, pen, touch) with inertia on release.
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !(e.target instanceof Element) || e.target.closest(FORM_TARGET)) return;
    dragCleanup.current?.();
    const rig = setup.rig;
    const width = Math.max(320, rootRef.current?.clientWidth ?? window.innerWidth);
    const rate = DRAG_TURN / width;
    const st = { id: e.pointerId, x0: e.clientX, last: e.clientX, t: performance.now(), v: 0, active: false };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== st.id) return;
      if (!st.active) {
        if (Math.abs(ev.clientX - st.x0) < DRAG_THRESHOLD) return;
        st.active = true;
        st.last = ev.clientX;
        st.t = performance.now();
        setRigDragging(rig, true);
        setDragging(true);
        return;
      }
      const now = performance.now();
      const dYaw = -(ev.clientX - st.last) * rate;
      const dt = Math.max(1, now - st.t) / 1000;
      st.v = st.v * 0.6 + (dYaw / dt) * 0.4;
      st.last = ev.clientX;
      st.t = now;
      actions.walk(dYaw);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== st.id) return;
      cleanup();
      if (!st.active) return;
      const idle = performance.now() - st.t > 90;
      setRigDragging(rig, false, idle ? 0 : st.v);
      setDragging(false);
      invalidateRef.current?.();
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      dragCleanup.current = null;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    dragCleanup.current = cleanup;
  };

  const overlayWorks = useMemo<HallOverlayWork[]>(
    () => works.map((w) => ({ slug: w.artwork.slug, title: w.artwork.title, author: w.artwork.author, seriesIndex: w.seriesIndex })),
    [works],
  );
  const seriesCount = layout.seriesArcs.length;
  const label = `Curved gallery hall: ${works.length} paintings in ${seriesCount} series.`;

  return (
    <div
      ref={rootRef}
      className={[s.root, dragging ? s.dragging : ''].filter(Boolean).join(' ')}
      tabIndex={0}
      role="region"
      aria-label="Gallery hall"
      aria-describedby="hall-keys"
      onPointerDown={onPointerDown}
    >
      <p id="hall-keys" className="visually-hidden">
        Arrow keys walk from painting to painting, Page Up and Page Down change series, Enter looks closer and opens the
        painting, Escape steps back. The list of paintings below links to every work.
      </p>
      <div ref={canvasRef} className={s.canvas}>
        <SceneCanvas
          fog={haunted ? HAUNTED_FOG : LIGHT_FOG}
          bloom={haunted}
          transparent
          label={label}
          camera={CAMERA}
          canvasProps={canvasProps}
        >
          <HallScene
            layout={layout}
            works={works}
            series={series}
            rig={setup.rig}
            reveal={setup.reveal}
            schedule={setup.schedule}
            startIndex={setup.start}
            reduced={reduced}
            haunted={haunted}
            api={api}
          />
        </SceneCanvas>
      </div>
      <HallOverlay
        series={series}
        activeIndex={activeSeriesIndex}
        facingIndex={facing}
        works={overlayWorks}
        focused={focusedId !== null && layout.items.some((it) => it.artworkId === focusedId)}
        onPrev={() => actions.stepSeries(-1)}
        onNext={() => actions.stepSeries(1)}
        onFocusWork={actions.focus}
      />
    </div>
  );
}

export default HallExperience;
