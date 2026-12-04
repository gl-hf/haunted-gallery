'use client';
/**
 * State shared between the clothesline DOM overlay and its R3F scene (one line is mounted at a time).
 * - `sway`: SWAY slider 0..1, persisted in localStorage `hg:sway` (default 0.5). The scene reads it
 *   with `useLineStore.getState().sway` inside `useFrame`.
 * - `index`: print nearest the viewport centre (written by the scene outside the frame loop).
 * - `request`: "run the line to print i" (keyboard links in the overlay); `seq` makes repeats distinct.
 */
import { create } from 'zustand';

export const SWAY_KEY = 'hg:sway';
export const DEFAULT_SWAY = 0.5;

export function parseSway(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw.trim() === '') return DEFAULT_SWAY;
  const v = Number(raw);
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULT_SWAY;
}

export function readStoredSway(): number {
  try {
    return parseSway(window.localStorage.getItem(SWAY_KEY));
  } catch {
    return DEFAULT_SWAY;
  }
}

interface LineState {
  sway: number;
  index: number;
  request: { index: number; seq: number } | null;
  setSway: (v: number) => void;
  hydrateSway: () => void;
  setIndex: (i: number) => void;
  requestIndex: (i: number) => void;
}

export const useLineStore = create<LineState>((set, get) => ({
  sway: DEFAULT_SWAY,
  index: 0,
  request: null,
  setSway: (v) => {
    const sway = parseSway(String(v));
    set({ sway });
    try {
      window.localStorage.setItem(SWAY_KEY, String(sway));
    } catch {
      // storage unavailable (private mode): keep the in-memory value
    }
  },
  hydrateSway: () => set({ sway: readStoredSway() }),
  setIndex: (index) => {
    if (get().index !== index) set({ index });
  },
  requestIndex: (index) => set((st) => ({ request: { index, seq: (st.request?.seq ?? 0) + 1 } })),
}));
