'use client';
/**
 * DOM ghosts for 2D pages and WebGL fallbacks (requirements 4.4–4.8, 4.10, 9.1).
 *
 * Each visit (component mount) hosts the ghosts from `hostedGhosts(location, caught)`. A hidden ghost waits
 * 5–14 s, then peeks out from behind an edge of an on-screen `[data-ghost-anchor]` element (else a `main img`,
 * else a viewport edge), chosen with the ghost's seeded RNG. It flees from the cursor (fleeStep) and fades,
 * or is caught with a click / Enter. Behaviour comes from the pure machine; this component only renders it,
 * from the shared frame loop, writing transforms directly.
 *
 * `?ghosts=now`: peek immediately and stay until caught (deterministic e2e).
 */
import { useCallback, useEffect, useState } from 'react';
import { useReducedMotion } from '@/lib/motion';
import { sound } from '@/sound';
import { readCaughtSnapshot, useGhostStore } from '@/stores/ghosts';
import type { GhostLocation } from './contracts';
import { pupilOffset, type Vec2 } from './eyesMath';
import { currentHauntFlags } from './flags';
import { onFrame } from './frameLoop';
import { GhostSprite } from './ghosts/GhostSprite';
import { ghostConfig, initialGhostState, isCatchable, stepInto, type GhostContext, type GhostState } from './ghosts/machine';
import { hostedGhosts, type GhostId } from './ghosts/registry';
import { fleeStep } from './ghosts/steering';
import { pointerState } from './pointer';
import { seededRandom } from './random';
import s from './haunted.module.css';

const W = 72; // sprite width (px)
const H = (W * 120) / 100; // sprite height (viewBox 100 × 120)
const OVERLAP = 6; // px the wrapper tucks behind the anchor edge
const REVEAL_X = 0.62; // fraction visible when peeking sideways
const REVEAL_Y = 0.58; // fraction visible when peeking over the top / from the bottom
const APPEAR_MS = 450;
const APPEAR_REDUCED_MS = 700;
const FLEE_SPEED = 380; // px/s
const POOF_MS = 520;
const GIGGLE_GAP_MS = 2500;

type Side = 'left' | 'right' | 'top' | 'vleft' | 'vright' | 'vbottom';

interface Placement {
  anchor: Element | null;
  side: Side;
  /** position along the edge, 0..1 */
  u: number;
}

interface Runtime {
  id: GhostId;
  rand: () => number;
  ctx: GhostContext;
  state: GhostState;
  prevPhase: GhostState['phase'];
  placement: Placement;
  appear: number;
  flee: Vec2;
  rendered: boolean;
  wrap: HTMLDivElement | null;
  button: HTMLButtonElement | null;
  eyes: SVGGElement | null;
  /** ghost centre this frame (viewport px) */
  center: Vec2;
}

let lastGiggle = 0;
function giggle(now: number, x: number) {
  if (now - lastGiggle < GIGGLE_GAP_MS) return;
  lastGiggle = now;
  sound.play('giggle', { rate: 0.9 + 0.25 * (x / Math.max(1, window.innerWidth)) });
}

function headerHeight(): number {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h'));
  return Number.isFinite(v) ? v : 66;
}

function choosePlacement(rand: () => number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const top = headerHeight();
  const marked = Array.from(document.querySelectorAll('[data-ghost-anchor]'));
  const pool = marked.length ? marked : Array.from(document.querySelectorAll('main img'));
  const candidates: { el: Element; sides: Side[] }[] = [];
  for (const el of pool) {
    const r = el.getBoundingClientRect();
    if (r.width < 80 || r.height < 80) continue;
    if (r.bottom < top + 60 || r.top > vh - 60 || r.right < 40 || r.left > vw - 40) continue;
    const sides: Side[] = [];
    if (r.left >= W * 0.75) sides.push('left');
    if (vw - r.right >= W * 0.75) sides.push('right');
    if (r.top - top >= H * 0.7 && r.top < vh - 20) sides.push('top');
    if (sides.length) candidates.push({ el, sides });
  }
  if (candidates.length) {
    const c = candidates[Math.floor(rand() * candidates.length) % candidates.length];
    return { anchor: c.el, side: c.sides[Math.floor(rand() * c.sides.length) % c.sides.length], u: 0.2 + rand() * 0.6 };
  }
  const sides: Side[] = ['vleft', 'vright', 'vbottom'];
  return { anchor: null, side: sides[Math.floor(rand() * 3) % 3], u: 0.25 + rand() * 0.5 };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Writes wrapper position + inner offset for the current appear progress. Returns false if the anchor is gone. */
function layout(rt: Runtime, reduced: boolean, bob: number, out: { wx: number; wy: number; ix: number; iy: number; rot: number }): boolean {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const top = headerHeight();
  const a = reduced ? 1 : rt.appear;
  const hideX = W * (1 - a * REVEAL_X);
  const hideY = H * (1 - a * REVEAL_Y);
  const { side, u, anchor } = rt.placement;
  out.ix = 0;
  out.iy = bob;
  out.rot = 0;
  if (anchor) {
    if (!anchor.isConnected) return false;
    const r = anchor.getBoundingClientRect();
    if (side === 'left' || side === 'right') {
      out.wx = side === 'left' ? r.left - W + OVERLAP : r.right - OVERLAP;
      out.wy = clamp(r.top + r.height * u - H / 2, Math.max(r.top, top + 8), Math.min(r.bottom - H, vh - H - 12));
      out.ix = side === 'left' ? hideX : -hideX;
      out.rot = side === 'left' ? -9 * a : 9 * a;
    } else {
      out.wx = clamp(r.left + r.width * u - W / 2, r.left, r.right - W);
      out.wy = r.top - H + OVERLAP;
      out.iy += hideY;
    }
  } else if (side === 'vleft' || side === 'vright') {
    out.wx = side === 'vleft' ? 0 : vw - W;
    out.wy = clamp(vh * u - H / 2, top + 20, vh - H - 20);
    out.ix = side === 'vleft' ? -hideX : hideX;
    out.rot = side === 'vleft' ? 9 * a : -9 * a;
  } else {
    out.wx = clamp(vw * u - W / 2, 20, vw - W - 20);
    out.wy = vh - H;
    out.iy += hideY;
  }
  return true;
}

function setReducedMotion(runtimes: Runtime[], reduced: boolean) {
  for (const rt of runtimes) rt.ctx.reducedMotion = reduced;
}

function catchRuntime(rt: Runtime): boolean {
  if (!isCatchable(rt.state)) return false;
  stepInto(rt.state, rt.state, { type: 'click' }, rt.ctx);
  return true;
}

function markGone(rt: Runtime) {
  rt.rendered = false;
}

function shouldRender(rt: Runtime): boolean {
  return isCatchable(rt.state) || (rt.state.phase === 'hidden' && rt.appear > 0.01);
}

export function DomGhosts({ location }: { location: GhostLocation }) {
  const reduced = useReducedMotion();
  // One visit = one mount: the hosted set is fixed for this visit.
  const [runtimes] = useState<Runtime[]>(() => {
    const flags = currentHauntFlags();
    const config = ghostConfig({ stay: flags.ghostsNow });
    return hostedGhosts(location, readCaughtSnapshot()).map((id) => {
      const rand = seededRandom(`ghost:${id}`);
      const ctx: GhostContext = { rand, reducedMotion: false, config };
      return {
        id,
        rand,
        ctx,
        state: initialGhostState(ctx),
        prevPhase: 'hidden',
        placement: { anchor: null, side: 'vright', u: 0.5 },
        appear: 0,
        flee: { x: 0, y: 0 },
        rendered: false,
        wrap: null,
        button: null,
        eyes: null,
        center: { x: -1e4, y: -1e4 },
      };
    });
  });
  const [shown, setShown] = useState<GhostId[]>([]);
  const [poofs, setPoofs] = useState<GhostId[]>([]);
  useEffect(() => setReducedMotion(runtimes, reduced), [reduced, runtimes]);

  useEffect(() => {
    const geo = { wx: 0, wy: 0, ix: 0, iy: 0, rot: 0 };
    const look: Vec2 = { x: 0, y: 0 };
    const stepOut: Vec2 = { x: 0, y: 0 };
    let changed = false;

    return onFrame((now, dt) => {
      for (const rt of runtimes) {
        const red = rt.ctx.reducedMotion;
        if (rt.state.phase === 'caught') continue;
        let others = false;
        for (const o of runtimes) if (o !== rt && isCatchable(o.state)) others = true;
        const focused = rt.button !== null && document.activeElement === rt.button;
        // keyboard users get all the time they need
        stepInto(rt.state, rt.state, { type: 'tick', dt: focused ? 0 : dt, blocked: others }, rt.ctx);

        if (rt.prevPhase === 'hidden' && rt.state.phase === 'peek') {
          rt.placement = choosePlacement(rt.rand);
          rt.flee.x = 0;
          rt.flee.y = 0;
          rt.appear = 0;
          rt.wrap?.classList.remove(s.ghostClipFree);
          giggle(now, rt.center.x);
        }
        if (rt.prevPhase === 'peek' && rt.state.phase === 'flee') rt.wrap?.classList.add(s.ghostClipFree);
        if (rt.prevPhase === 'flee' && rt.state.phase === 'hidden') rt.appear = 0; // faded out: no slide-back
        rt.prevPhase = rt.state.phase;

        // appear progress (slide / fade)
        const target = rt.state.phase === 'peek' ? 1 : rt.state.phase === 'flee' ? rt.appear : 0;
        const rate = dt / (red ? APPEAR_REDUCED_MS : APPEAR_MS);
        rt.appear = target > rt.appear ? Math.min(target, rt.appear + rate) : Math.max(target, rt.appear - rate);

        const render = shouldRender(rt);
        if (render !== rt.rendered) {
          rt.rendered = render;
          changed = true;
        }
        if (!render || !rt.wrap || !rt.button) continue;

        const bob = red || rt.ctx.config?.stay ? 0 : Math.sin(now / 320) * 2.5;
        if (!layout(rt, red, bob, geo)) continue;
        rt.center.x = geo.wx + geo.ix + rt.flee.x + W / 2;
        rt.center.y = geo.wy + geo.iy + rt.flee.y + H / 2;

        // flee steering and fade
        let opacity = red ? easeOut(rt.appear) : 1;
        if (rt.state.phase === 'flee') {
          const dur = red ? rt.ctx.config!.fleeMsReduced : rt.ctx.config!.fleeMs;
          const k = Math.min(1, rt.state.elapsed / dur);
          opacity = 1 - k;
          if (!red) {
            fleeStep(rt.center, pointerState, FLEE_SPEED, dt / 1000, Math.sin(now / 90) * 1.5, stepOut);
            rt.flee.x += stepOut.x - rt.center.x;
            rt.flee.y += stepOut.y - rt.center.y;
          }
        } else if (rt.state.phase === 'peek' && pointerState.has && !pointerState.focus && !pointerState.coarse) {
          const d = Math.hypot(pointerState.x - rt.center.x, pointerState.y - rt.center.y);
          stepInto(rt.state, rt.state, { type: 'pointer', distance: d }, rt.ctx);
        }

        rt.wrap.style.transform = `translate3d(${geo.wx.toFixed(1)}px, ${geo.wy.toFixed(1)}px, 0)`;
        rt.button.style.transform = `translate3d(${(geo.ix + rt.flee.x).toFixed(1)}px, ${(geo.iy + rt.flee.y).toFixed(1)}px, 0) rotate(${geo.rot.toFixed(1)}deg)`;
        rt.button.style.opacity = opacity.toFixed(3);

        if (rt.eyes) {
          if (red) rt.eyes.removeAttribute('transform');
          else {
            look.x = pointerState.x;
            look.y = pointerState.y;
            const o = pupilOffset(rt.center, look, 3.2, look);
            rt.eyes.setAttribute('transform', `translate(${o.x.toFixed(2)} ${o.y.toFixed(2)})`);
          }
        }
      }
      if (changed) {
        changed = false;
        setShown(runtimes.filter((r) => r.rendered).map((r) => r.id));
      }
    });
  }, [runtimes]);

  const catchIt = useCallback(
    (id: GhostId) => {
      const rt = runtimes.find((r) => r.id === id);
      if (!rt || !catchRuntime(rt)) return;
      useGhostStore.getState().catchGhost(id);
      setPoofs((p) => [...p, id]);
      setTimeout(() => {
        markGone(rt);
        setPoofs((p) => p.filter((x) => x !== id));
        setShown((sh) => sh.filter((x) => x !== id));
      }, POOF_MS);
    },
    [runtimes],
  );

  return (
    <>
      {runtimes
        .filter((rt) => shown.includes(rt.id) || poofs.includes(rt.id))
        .map((rt) => {
          const poof = poofs.includes(rt.id);
          return (
            <div
              key={rt.id}
              className={rt.state.phase === 'flee' || poof ? `${s.ghostClip} ${s.ghostClipFree}` : s.ghostClip}
              style={{ width: W, height: H, transform: 'translate3d(-9999px, -9999px, 0)' }}
              ref={(el) => {
                rt.wrap = el;
              }}
            >
              <button
                type="button"
                aria-label="Catch the ghost"
                data-testid={`ghost-${rt.id}`}
                data-ghost-phase={poof ? 'caught' : rt.state.phase}
                className={s.ghostButton}
                style={{ opacity: 0, position: 'relative' }}
                disabled={poof}
                ref={(el) => {
                  rt.button = el;
                }}
                onClick={() => catchIt(rt.id)}
              >
                <span className={poof ? `${s.ghostInner} ${s.ghostPoof}` : s.ghostInner}>
                  <GhostSprite
                    size={W}
                    eyesRef={(el) => {
                      rt.eyes = el;
                    }}
                  />
                </span>
              </button>
            </div>
          );
        })}
    </>
  );
}

function easeOut(t: number) {
  return 1 - (1 - t) * (1 - t);
}
