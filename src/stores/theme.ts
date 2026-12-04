'use client';
import { create } from 'zustand';
import { THEME_STORAGE_KEY, parseChoice, resolveTheme, type Theme, type ThemeChoice } from '@/lib/theme';

/** CONTRACT: global theme store. `<html data-theme>` always mirrors `theme`. */
interface ThemeState {
  theme: Theme;
  choice: ThemeChoice | null;
  /** true while the midnight flicker transition plays */
  flickering: boolean;
  /** Called once on the client: reads localStorage + clock (+ ?theme= override). */
  hydrate: () => void;
  /** Explicit user choice from the toggle. Persisted; beats the midnight auto-switch. */
  choose: (theme: Theme) => void;
  toggle: () => void;
  /** Automatic switch (midnight scheduler). Does not persist a user choice. */
  applyAuto: (theme: Theme, opts?: { flicker?: boolean }) => void;
  setFlickering: (v: boolean) => void;
}

function writeDom(theme: Theme) {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: 'light',
  choice: null,
  flickering: false,
  hydrate: () => {
    let choice: ThemeChoice | null = null;
    try {
      choice = parseChoice(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      /* storage blocked */
    }
    let theme = resolveTheme(choice, new Date());
    const q = new URLSearchParams(window.location.search).get('theme');
    if (q === 'light' || q === 'haunted') theme = q;
    writeDom(theme);
    set({ theme, choice });
  },
  choose: (theme) => {
    const choice: ThemeChoice = { theme, at: Date.now() };
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(choice));
    } catch {
      /* ignore */
    }
    writeDom(theme);
    set({ theme, choice });
  },
  toggle: () => get().choose(get().theme === 'light' ? 'haunted' : 'light'),
  applyAuto: (theme, opts) => {
    writeDom(theme);
    set({ theme, flickering: Boolean(opts?.flicker) });
  },
  setFlickering: (flickering) => set({ flickering }),
}));
