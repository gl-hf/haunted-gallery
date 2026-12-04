'use client';
import { useThemeStore } from '@/stores/theme';
import { sound } from '@/sound';
import { MoonIcon, SunIcon } from './icons';
import s from './Header.module.css';

/** Sun in light mode, moon in haunted mode. An explicit choice beats the midnight auto-switch until noon. */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useThemeStore((st) => st.theme);
  const haunted = theme === 'haunted';
  return (
    <button
      type="button"
      className={[s.iconButton, className].filter(Boolean).join(' ')}
      aria-label={haunted ? 'Switch to light mode' : 'Switch to haunted mode'}
      title={haunted ? 'Light mode' : 'Haunted mode'}
      data-testid="theme-toggle"
      onMouseEnter={() => sound.play('ui-short')}
      onClick={() => {
        useThemeStore.getState().toggle();
        sound.play('ui-long');
      }}
    >
      {haunted ? <MoonIcon /> : <SunIcon />}
    </button>
  );
}
