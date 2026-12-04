'use client';
/**
 * <EntryGate /> — mounted once in the site layout, above everything (z-index above the header).
 *
 * Sequence: Preloader → SoundGate → leave.
 *  - Preloader: one centred line of 10 `= - +` glyphs re-scrambled every 60 ms (static under
 *    reduced motion), settling into a dash line from the centre out. Finishes when
 *    `document.fonts.ready` resolved, a minimum time passed (1.4 s, reduced 0.4 s) and
 *    `useLoadingStore.pending` stayed 0 for 200 ms, or after a 6 s cap. `useSceneStore.phase`
 *    is 'loading' during this step.
 *  - SoundGate (`phase = 'gate'`): "ENTER WITH SOUND" (awaits `sound.enable(theme)` inside the
 *    click) / "ENTER IN SILENCE". Both write sessionStorage `hg:entered = '1'`.
 *  - Leave: `phase = 'entered'` is set immediately so scenes start their reveal under the 600 ms
 *    crossfade (hairline sweep); the overlay unmounts afterwards.
 *
 * Skipped entirely (phase 'entered' at once) when sessionStorage `hg:entered === '1'`, `?gate=0`,
 * or the path is under `/admin`. An inline boot script hides the server-rendered overlay before
 * first paint in those cases, so returning visitors see no flash.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type SyntheticEvent } from 'react';
import { usePathname } from 'next/navigation';
import { sound } from '@/sound';
import { useReducedMotion } from '@/lib/motion';
import { useSceneStore } from '@/stores/scene';
import { useThemeStore } from '@/stores/theme';
import { useLoadingStore } from './loadingStore';
import {
  GATE_TIMING,
  GLYPH_COUNT,
  gateBootScript,
  markEntered,
  readGateSkipInput,
  scrambleGlyphs,
  settleGlyphs,
  shouldSkipGate,
} from './gate';
import s from './EntryGate.module.css';

export { scrambleGlyphs } from './gate';

type Mode = 'preload' | 'gate' | 'leaving' | 'done';

const noopSubscribe = () => () => {};
/** false during SSR and the hydration pass, true for client renders afterwards. */
const useIsClientRender = () =>
  useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );

const stop = (e: SyntheticEvent) => e.stopPropagation();

export function EntryGate() {
  const pathname = usePathname() ?? '';
  const client = useIsClientRender();
  // Decide once per mount (entering writes the flag that would otherwise skip mid-exit).
  const [skipDecision, setSkipDecision] = useState<boolean | null>(null);
  if (client && skipDecision === null) setSkipDecision(shouldSkipGate(readGateSkipInput(pathname)));
  const skip = skipDecision === true;
  const reduced = useReducedMotion();
  const setPhase = useSceneStore((st) => st.setPhase);
  const [mode, setMode] = useState<Mode>('preload');

  useEffect(() => {
    if (skip) setPhase('entered');
  }, [skip, setPhase]);

  const leaveMs = reduced ? GATE_TIMING.leaveReducedMs : GATE_TIMING.leaveMs;

  const onPreloaded = useCallback(() => {
    setMode('gate');
    setPhase('gate');
  }, [setPhase]);

  const enter = useCallback(() => {
    markEntered();
    setPhase('entered');
    setMode('leaving');
  }, [setPhase]);

  useEffect(() => {
    if (mode !== 'leaving') return;
    const id = window.setTimeout(() => setMode('done'), leaveMs);
    return () => window.clearTimeout(id);
  }, [mode, leaveMs]);

  if (skip || mode === 'done') return null;

  return (
    <>
      {client ? null : <script dangerouslySetInnerHTML={{ __html: gateBootScript }} />}
      <div
        className={[s.overlay, mode === 'leaving' ? s.leaving : ''].filter(Boolean).join(' ')}
        style={{ '--gate-leave': `${leaveMs}ms` } as CSSProperties}
        data-testid="entry-gate"
        data-mode={mode}
        onWheel={stop}
        onPointerDown={stop}
        onTouchMove={stop}
        onKeyDown={stop}
      >
        {mode === 'preload' ? <Preloader reduced={reduced} onDone={onPreloaded} /> : null}
        {mode === 'gate' || mode === 'leaving' ? <SoundGate onEnter={enter} /> : null}
        <span className={s.hairline} aria-hidden="true" />
      </div>
    </>
  );
}

function Preloader({ reduced, onDone }: { reduced: boolean; onDone: () => void }) {
  const lineRef = useRef<HTMLSpanElement>(null);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const start = Date.now();
    const minMs = reduced ? GATE_TIMING.minPreloadReducedMs : GATE_TIMING.minPreloadMs;
    let fontsReady = typeof document === 'undefined' || !document.fonts?.ready;
    let cancelled = false;
    if (!fontsReady) {
      document.fonts.ready.then(
        () => (fontsReady = true),
        () => (fontsReady = true),
      );
    }

    let idleSince: number | null = useLoadingStore.getState().pending === 0 ? start : null;
    const unsub = useLoadingStore.subscribe((st) => {
      if (st.pending === 0) idleSince ??= Date.now();
      else idleSince = null;
    });

    let base = scrambleGlyphs(Math.random, GLYPH_COUNT);
    let readyAt: number | null = null;

    const render = (text: string) => {
      const el = lineRef.current;
      if (!el) return;
      el.textContent = text;
      el.dataset.text = text;
    };

    const tick = () => {
      if (cancelled) return;
      const now = Date.now();
      const elapsed = now - start;
      const capped = elapsed >= GATE_TIMING.capMs;
      const idle = idleSince !== null && now - idleSince >= GATE_TIMING.idleDebounceMs;
      const ready = capped || (fontsReady && idle && elapsed >= minMs);
      if (ready && readyAt === null) readyAt = now;

      // Progressive settle: up to 70 % with time, the rest once everything is ready.
      const timeSettle = 0.7 * Math.min(1, elapsed / Math.max(minMs, 1));
      const settle = readyAt === null ? timeSettle : Math.min(1, timeSettle + (now - readyAt) / GATE_TIMING.settleMs);
      if (!reduced) base = scrambleGlyphs(Math.random, GLYPH_COUNT);
      render(settleGlyphs(base, settle));

      if (readyAt !== null && now - readyAt >= GATE_TIMING.settleMs) {
        cancelled = true;
        doneRef.current();
      }
    };

    tick();
    const id = window.setInterval(tick, GATE_TIMING.tickMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      unsub();
    };
  }, [reduced]);

  return (
    <div className={s.preloader} role="status" aria-live="polite">
      <span className={s.srOnly}>Loading the gallery</span>
      <span ref={lineRef} className={s.glyphs} aria-hidden="true" data-text="=-+=-+=-+=" suppressHydrationWarning>
        =-+=-+=-+=
      </span>
    </div>
  );
}

function SoundGate({ onEnter }: { onEnter: () => void }) {
  const soundRef = useRef<HTMLButtonElement>(null);
  const silenceRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Focus "with sound" (the first button). Returning visitors with localStorage hg:sound === 'on'
    // land there too: browsers still need this click before audio may start, so the gate always shows.
    soundRef.current?.focus();
  }, []);

  const withSound = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await sound.enable(useThemeStore.getState().theme);
    } catch (err) {
      console.warn('[EntryGate] sound could not start, entering in silence.', err);
    }
    onEnter();
  };

  const inSilence = () => {
    if (busy) return;
    setBusy(true);
    // Records 'off' so sound is not restored on the next gesture after a reload.
    sound.disable();
    onEnter();
  };

  // Minimal focus trap between the two buttons while the dialog is open.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const first = soundRef.current;
    const last = silenceRef.current;
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className={s.gate} role="dialog" aria-modal="true" aria-labelledby="entry-gate-title" aria-describedby="entry-gate-desc" onKeyDown={onKeyDown}>
      <p className={s.overline}>HAUNTED GALLERY — KIROWEEN 2026</p>
      <h2 id="entry-gate-title" className={s.title}>
        ENTER THE GALLERY
      </h2>
      <p id="entry-gate-desc" className={s.lede}>
        Headphones recommended. Sound is optional.
      </p>
      <div className={s.actions}>
        <button ref={soundRef} type="button" className={`${s.button} ${s.inverse}`} onClick={withSound} disabled={busy}>
          ENTER WITH SOUND
        </button>
        <button ref={silenceRef} type="button" className={`${s.button} ${s.outline}`} onClick={inSilence} disabled={busy}>
          ENTER IN SILENCE
        </button>
      </div>
    </div>
  );
}
