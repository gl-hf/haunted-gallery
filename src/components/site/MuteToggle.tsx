'use client';
import { sound, useSoundState } from '@/sound';
import { useThemeStore } from '@/stores/theme';
import { SpeakerIcon } from './icons';
import s from './Header.module.css';

/**
 * Global mute. If the visitor entered in silence, the first click enables sound
 * (a user gesture, so the AudioContext may start); afterwards it toggles mute.
 */
export function MuteToggle({ className }: { className?: string }) {
  const { enabled, muted } = useSoundState();
  const silent = !enabled || muted;
  return (
    <button
      type="button"
      className={[s.iconButton, className].filter(Boolean).join(' ')}
      aria-label={silent ? 'Unmute sound' : 'Mute sound'}
      aria-pressed={silent}
      title={silent ? 'Sound off' : 'Sound on'}
      data-testid="mute-toggle"
      onMouseEnter={() => sound.play('ui-short')}
      onClick={() => {
        if (!enabled) {
          void sound.enable(useThemeStore.getState().theme).then(() => {
            if (sound.muted) sound.setMuted(false);
          });
          return;
        }
        sound.setMuted(!muted);
        if (muted) sound.play('ui-long');
      }}
    >
      <SpeakerIcon muted={silent} />
    </button>
  );
}
