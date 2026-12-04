'use client';
import { create } from 'zustand';

/**
 * Open state of the Ctrl/⌘ K search palette.
 * Other modules can open it without importing this store by dispatching
 * `window.dispatchEvent(new Event(OPEN_SEARCH_EVENT))`.
 */
export const OPEN_SEARCH_EVENT = 'hg:open-search';

interface SearchState {
  open: boolean;
  setOpen: (open: boolean) => void;
  toggle: () => void;
}

export const useSearchStore = create<SearchState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  toggle: () => set((s) => ({ open: !s.open })),
}));

export function openSearch() {
  useSearchStore.getState().setOpen(true);
}
