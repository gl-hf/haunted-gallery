'use client';
/**
 * 3D ghosts that are currently visible register a catch handler here so HauntedOverlay can render an
 * equivalent (visually hidden, focusable) "Catch the ghost" button for keyboard and screen-reader users
 * (requirement 4.10). Updated on phase changes only, never per frame.
 */
import { create } from 'zustand';

interface PeekRegistryState {
  peeking: Record<string, () => void>;
  register: (id: string, onCatch: () => void) => void;
  unregister: (id: string) => void;
}

export const usePeekRegistry = create<PeekRegistryState>((set) => ({
  peeking: {},
  register: (id, onCatch) => set((s) => ({ peeking: { ...s.peeking, [id]: onCatch } })),
  unregister: (id) =>
    set((s) => {
      if (!(id in s.peeking)) return s;
      const next = { ...s.peeking };
      delete next[id];
      return { peeking: next };
    }),
}));
