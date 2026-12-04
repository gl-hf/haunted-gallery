'use client';
/**
 * Dev overlay for the sound engine: AudioContext state, master / duck / bus gains and live RMS meters.
 * Shown with `?sounddebug=1` (remembered in sessionStorage) or in `next dev`. Hidden from visitors otherwise.
 * Also exposes `window.__hgSoundDebug()` for the Playwright sound probe (scripts/probe-sound.mjs).
 * Polls at 5 Hz with setInterval and writes text directly; it never re-renders React per tick.
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { sound } from './index';
import s from './SoundDebugOverlay.module.css';

const FLAG = 'hg:sound-debug';

function wanted(): boolean {
  if (typeof window === 'undefined') return false;
  const q = new URLSearchParams(window.location.search).get('sounddebug');
  try {
    if (q === '1') sessionStorage.setItem(FLAG, '1');
    if (q === '0') sessionStorage.removeItem(FLAG);
    return sessionStorage.getItem(FLAG) === '1' || process.env.NODE_ENV === 'development';
  } catch {
    return q === '1';
  }
}

const db = (v: number) => (Number.isFinite(v) ? `${v.toFixed(0)} dB` : '−∞');
const lin = (v: number) => v.toFixed(2);

export function snapshot() {
  const d = sound.debug();
  return {
    enabled: sound.enabled,
    muted: sound.muted,
    preference: sound.preference,
    state: sound.contextState,
    ...(d ?? {}),
  };
}

const noSubscribe = () => () => {};

export function SoundDebugOverlay() {
  // Client-only flag (URL / sessionStorage); the server snapshot is "off", so hydration stays consistent.
  const on = useSyncExternalStore(noSubscribe, wanted, () => false);
  const pre = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!on) return;
    (window as unknown as { __hgSoundDebug?: typeof snapshot }).__hgSoundDebug = snapshot;
    const id = window.setInterval(() => {
      const el = pre.current;
      if (!el) return;
      const d = snapshot();
      const lines = [
        `ctx      ${d.state}${'currentTime' in d && d.currentTime !== undefined ? `  t=${d.currentTime.toFixed(1)}s` : ''}`,
        `enabled  ${d.enabled}   muted ${d.muted}   pref ${d.preference ?? '—'}`,
      ];
      if ('master' in d && d.master !== undefined && d.buses && d.meters) {
        lines.push(
          `master   ${lin(d.master)}   duck ${db(d.duckDb ?? 0)}   paused ${d.paused}   theme ${d.theme}`,
          `music    ${lin(d.buses.music)}  ${db(d.meters.music)}`,
          `ambient  ${lin(d.buses.ambient)}  ${db(d.meters.ambient)}`,
          `sfx      ${lin(d.buses.sfx)}  ${db(d.meters.sfx)}`,
          `sceneBus ${lin(d.buses.scene)}  ${db(d.meters.scene)}`,
          `OUT      ${db(d.meters.out)}   layers ${d.layers}  voices ${d.voices}`,
        );
      }
      if ('scene' in d && d.scene) {
        const sc = d.scene;
        const signed = (v: number | null) => (v === null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(2)}`);
        lines.push(
          `scene    ${sc.id ?? '—'}${sc.night ? ' (night)' : ''}   fading ${sc.fading}   shots ${d.oneShots ? 'on' : 'off'}`,
          `source   pan ${signed(sc.pan)}   prox ${sc.proximity === null ? '—' : sc.proximity.toFixed(2)}   last ${sc.lastShot ?? '—'}`,
        );
      } else {
        lines.push(`scene    ${sound.currentScene ?? '—'} (waiting for sound)`);
      }
      el.textContent = lines.join('\n');
      el.dataset.state = d.state;
    }, 200);
    return () => window.clearInterval(id);
  }, [on]);

  if (!on) return null;
  return <pre ref={pre} className={s.overlay} data-testid="sound-debug" aria-hidden="true" />;
}
