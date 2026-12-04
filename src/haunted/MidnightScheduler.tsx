'use client';
/**
 * Arms the midnight / 05:00 timer (requirements 2.3–2.5, 2.7, 2.8) and runs the `?haunt=midnight` demo:
 * a small clock HUD counts 23:59:57 → 00:00:00 after the visitor enters, then the lights fail.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { resolveTheme } from '@/lib/theme';
import { useSceneStore } from '@/stores/scene';
import { useThemeStore } from '@/stores/theme';
import { parseHauntFlags } from './flags';
import { createMidnightScheduler, DEMO_COUNTDOWN } from './midnight';
import s from './haunted.module.css';

const noopSubscribe = () => () => {};
const getSearch = () => window.location.search;
const getServerSearch = () => '';

/** Re-resolve after sleep / hidden tabs: switch (with flicker when it becomes haunted) if the clock disagrees. */
function reResolve() {
  const st = useThemeStore.getState();
  const want = resolveTheme(st.choice, new Date());
  if (want !== st.theme) st.applyAuto(want, { flicker: want === 'haunted' });
}

export function MidnightScheduler() {
  const entered = useSceneStore((st) => st.phase === 'entered');
  const search = useSyncExternalStore(noopSubscribe, getSearch, getServerSearch);
  const { hauntMidnight, themeOverride } = parseHauntFlags(search);
  const [tick, setTick] = useState(-1);

  // Real scheduler: not under ?theme= (per-load override) or ?haunt=midnight (simulated clock).
  const armReal = !hauntMidnight && !themeOverride;
  useEffect(() => {
    if (!armReal) return;
    const scheduler = createMidnightScheduler();
    scheduler.start();
    const onVisible = () => {
      if (document.hidden) return;
      reResolve();
      scheduler.rearm();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      scheduler.stop();
    };
  }, [armReal]);

  // Demo countdown: starts once the visitor has entered; 00:00:00 triggers the flicker switch.
  useEffect(() => {
    if (!hauntMidnight || !entered) return;
    const last = DEMO_COUNTDOWN.length - 1;
    let i = -1;
    let interval: ReturnType<typeof setInterval> | undefined;
    const advance = () => {
      i += 1;
      setTick(i);
      if (i === last) useThemeStore.getState().applyAuto('haunted', { flicker: true });
      if (i > last) clearInterval(interval); // 00:00:00 lingers one second, then the HUD fades
    };
    const start = setTimeout(() => {
      advance();
      interval = setInterval(advance, 1000);
    }, 0);
    return () => {
      clearTimeout(start);
      clearInterval(interval);
    };
  }, [hauntMidnight, entered]);

  if (!hauntMidnight || tick < 0) return null;
  const last = DEMO_COUNTDOWN.length - 1;
  const label = DEMO_COUNTDOWN[Math.min(tick, last)];
  const cls = [s.clockHud, tick >= last ? s.clockMidnight : '', tick > last ? s.clockGone : ''].filter(Boolean).join(' ');
  return (
    <div className={cls} data-testid="midnight-hud" aria-hidden="true">
      <span className={s.clockDot} />
      <span>{label}</span>
    </div>
  );
}
