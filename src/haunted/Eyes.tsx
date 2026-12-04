'use client';
/**
 * Watching eyes in the dark edges of the viewport (requirement 6). Decorative: aria-hidden, pointer-transparent,
 * hidden below 700px. Pupils follow the cursor, pairs blink independently, and the eyes retreat (fade out)
 * when the cursor comes within ~140px, creeping back slowly when it leaves.
 * Reduced motion: static, half-closed, no tracking.
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useReducedMotion } from '@/lib/motion';
import { EYE_BLINK_MS, eyeVisibility, nextBlinkDelay, PUPIL_TRAVEL, pupilOffset, type Vec2 } from './eyesMath';
import { smoothFactor } from './flashlightMath';
import { onFrame } from './frameLoop';
import { pointerState } from './pointer';
import { mulberry32 } from './random';
import s from './haunted.module.css';

/** SVG geometry (viewBox 64 × 24): two almond eyes centred at x = 16 and 48. */
const VB_W = 64;
const VB_H = 24;
const EYE_RX = 12;
const EYE_CENTERS = [16, 48] as const;
const ALMOND = (cx: number) => `M${cx - EYE_RX} 12 Q${cx} 1.5 ${cx + EYE_RX} 12 Q${cx} 22.5 ${cx - EYE_RX} 12 Z`;

interface PairSpec {
  key: string;
  style: CSSProperties;
  width: number;
  tilt: number;
}

/** bottom-left, top-right below the header, right edge middle, bottom-right */
const PAIRS: PairSpec[] = [
  { key: 'bl', style: { left: '2.2vw', bottom: '24vh' }, width: 46, tilt: -4 },
  { key: 'tr', style: { right: '16vw', top: 'calc(var(--header-h) + 64px)' }, width: 34, tilt: 3 },
  { key: 'rm', style: { right: '1.6vw', top: '47vh' }, width: 40, tilt: -2 },
  { key: 'br', style: { right: '11vw', bottom: '15vh' }, width: 30, tilt: 5 },
];

function EyePair({ spec, reduced, register }: { spec: PairSpec; reduced: boolean; register: (el: PairRefs | null) => void }) {
  const clipId = useId().replace(/:/g, '');
  const wrap = useRef<HTMLDivElement>(null);
  const lid = useRef<SVGGElement>(null);
  const p0 = useRef<SVGCircleElement>(null);
  const p1 = useRef<SVGCircleElement>(null);

  useEffect(() => {
    if (!wrap.current || !lid.current || !p0.current || !p1.current) return;
    register({ wrap: wrap.current, lid: lid.current, pupils: [p0.current, p1.current], width: spec.width });
    return () => register(null);
  }, [register, spec.width]);

  return (
    <div
      ref={wrap}
      className={reduced ? `${s.eyes} ${s.eyesReduced}` : s.eyes}
      style={{ ...spec.style, transform: `rotate(${spec.tilt}deg)` }}
      data-testid="haunt-eyes"
    >
      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} width={spec.width} height={(spec.width * VB_H) / VB_W} aria-hidden="true" focusable="false">
        <defs>
          {EYE_CENTERS.map((cx, i) => (
            <clipPath key={cx} id={`${clipId}-${i}`}>
              <path d={ALMOND(cx)} />
            </clipPath>
          ))}
        </defs>
        <g ref={lid} className={reduced ? `${s.eyeLid} ${s.eyeLidHalf}` : s.eyeLid}>
          {EYE_CENTERS.map((cx) => (
            <path key={cx} d={ALMOND(cx)} className={s.sclera} />
          ))}
          <g className={s.pupils}>
            {EYE_CENTERS.map((cx, i) => (
              <g key={cx} clipPath={`url(#${clipId}-${i})`}>
                <circle ref={i === 0 ? p0 : p1} cx={cx} cy={12} r={3.3} className={s.pupil} />
              </g>
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}

interface PairRefs {
  wrap: HTMLDivElement;
  lid: SVGGElement;
  pupils: [SVGCircleElement, SVGCircleElement];
  width: number;
}

interface PairRuntime {
  refs: PairRefs | null;
  center: Vec2;
  opacity: number;
  nextBlink: number;
  blinkUntil: number;
  blinking: boolean;
  rand: () => number;
}

function setPairRefs(rt: PairRuntime, refs: PairRefs | null) {
  rt.refs = refs;
}

function measurePairs(rts: PairRuntime[]) {
  for (const rt of rts) {
    if (!rt.refs) continue;
    const r = rt.refs.wrap.getBoundingClientRect();
    rt.center.x = r.left + r.width / 2;
    rt.center.y = r.top + r.height / 2;
  }
}

/** Starts tracking / blinking for all pairs on the shared frame loop; returns the stop function. */
function runEyes(rts: PairRuntime[]): () => void {
  const offset: Vec2 = { x: 0, y: 0 };
  const pointer: Vec2 = { x: 0, y: 0 };
  const eye: Vec2 = { x: 0, y: 0 };
  const measure = () => measurePairs(rts);
  measure();
  window.addEventListener('resize', measure);
  const start = performance.now();
  for (const rt of rts) rt.nextBlink = start + 1500 + nextBlinkDelay(rt.rand);

  const stop = onFrame((now, dt) => {
    pointer.x = pointerState.x;
    pointer.y = pointerState.y;
    for (const rt of rts) {
      const refs = rt.refs;
      if (!refs) continue;
      // retreat when the cursor is close, creep back slowly
      const dist = pointerState.has ? Math.hypot(pointer.x - rt.center.x, pointer.y - rt.center.y) : 1e4;
      const target = eyeVisibility(dist);
      const k = smoothFactor(dt, target < rt.opacity ? 160 : 1600);
      rt.opacity += (target - rt.opacity) * k;
      refs.wrap.style.opacity = rt.opacity.toFixed(3);

      // pupils (viewBox units: px / scale)
      const scale = refs.width / VB_W;
      for (let i = 0; i < 2; i++) {
        eye.x = rt.center.x + (EYE_CENTERS[i] - VB_W / 2) * scale;
        eye.y = rt.center.y;
        pupilOffset(eye, pointer, PUPIL_TRAVEL * EYE_RX * scale, offset);
        refs.pupils[i].setAttribute('transform', `translate(${(offset.x / scale).toFixed(2)} ${((offset.y / scale) * 0.55).toFixed(2)})`);
      }

      // blinking
      if (!rt.blinking && now >= rt.nextBlink) {
        rt.blinking = true;
        rt.blinkUntil = now + EYE_BLINK_MS;
        refs.lid.style.transform = 'scaleY(0.05)';
      } else if (rt.blinking && now >= rt.blinkUntil) {
        rt.blinking = false;
        rt.nextBlink = now + nextBlinkDelay(rt.rand);
        refs.lid.style.transform = '';
      }
    }
  });
  return () => {
    stop();
    window.removeEventListener('resize', measure);
  };
}

export function Eyes() {
  const reduced = useReducedMotion();
  const [runtimes] = useState<PairRuntime[]>(() =>
    PAIRS.map((_, i) => ({
      refs: null,
      center: { x: 0, y: 0 },
      opacity: 0,
      nextBlink: 0,
      blinkUntil: 0,
      blinking: false,
      rand: mulberry32(0x5eed + i * 977),
    })),
  );
  const [registers] = useState(() => runtimes.map((rt) => (refs: PairRefs | null) => setPairRefs(rt, refs)));

  useEffect(() => {
    if (reduced) return;
    return runEyes(runtimes);
  }, [reduced, runtimes]);

  return (
    <>
      {PAIRS.map((p, i) => (
        <EyePair key={p.key} spec={p} reduced={reduced} register={registers[i]} />
      ))}
    </>
  );
}
