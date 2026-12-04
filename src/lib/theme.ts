/**
 * CONTRACT FILE: theme resolution.
 *
 * Themes: "light" (quiet editorial look) and "haunted" (rich black, flashlight, ghosts).
 * Rule: an explicit user choice wins until the next local noon ("for the rest of the night").
 * Without a valid choice, haunted is active 00:00–04:59 local time, light otherwise.
 */
export type Theme = 'light' | 'haunted';

export interface ThemeChoice {
  theme: Theme;
  /** epoch ms when the choice was made */
  at: number;
}

export const THEME_STORAGE_KEY = 'hg:theme-choice';
export const HAUNT_START_HOUR = 0;
export const HAUNT_END_HOUR = 5; // exclusive

export function isHauntingHour(now: Date): boolean {
  const h = now.getHours();
  return h >= HAUNT_START_HOUR && h < HAUNT_END_HOUR;
}

/** The moment a user choice made at `at` stops applying: the next local 12:00 after it. */
export function choiceExpiry(at: number): number {
  const d = new Date(at);
  const noon = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
  if (noon.getTime() <= at) noon.setDate(noon.getDate() + 1);
  return noon.getTime();
}

export function isChoiceActive(choice: ThemeChoice | null | undefined, now: Date): choice is ThemeChoice {
  if (!choice) return false;
  if (choice.theme !== 'light' && choice.theme !== 'haunted') return false;
  if (!Number.isFinite(choice.at) || choice.at > now.getTime() + 60_000) return false;
  return now.getTime() < choiceExpiry(choice.at);
}

export function resolveTheme(choice: ThemeChoice | null | undefined, now: Date): Theme {
  if (isChoiceActive(choice, now)) return choice.theme;
  return isHauntingHour(now) ? 'haunted' : 'light';
}

/** Next local midnight strictly after `now` (DST-safe: built from calendar fields). */
export function nextMidnight(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
}

export function parseChoice(raw: string | null): ThemeChoice | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ThemeChoice>;
    if ((v.theme === 'light' || v.theme === 'haunted') && typeof v.at === 'number') return { theme: v.theme, at: v.at };
  } catch {
    /* ignore */
  }
  return null;
}

/**
 * Inline <head> script (stringified) that sets data-theme before first paint.
 * Must stay dependency-free and mirror resolveTheme.
 */
export const themeBootScript = `(function(){try{var d=document.documentElement;var q=new URLSearchParams(location.search);var t='light';var now=Date.now();var h=new Date().getHours();var c=null;try{c=JSON.parse(localStorage.getItem('${THEME_STORAGE_KEY}')||'null')}catch(e){}var active=false;if(c&&(c.theme==='light'||c.theme==='haunted')&&typeof c.at==='number'){var a=new Date(c.at);var n=new Date(a.getFullYear(),a.getMonth(),a.getDate(),12,0,0,0).getTime();if(n<=c.at)n+=86400000;active=now<n&&c.at<=now+60000}if(active){t=c.theme}else if(h>=${HAUNT_START_HOUR}&&h<${HAUNT_END_HOUR}){t='haunted'}if(q.get('theme')==='haunted'||q.get('theme')==='light'){t=q.get('theme')}d.dataset.theme=t;if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches){d.dataset.motion='reduced'}}catch(e){}})();`;
