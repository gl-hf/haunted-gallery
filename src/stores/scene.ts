'use client';
import { create } from 'zustand';

/** CONTRACT: cross-cutting experience state shared by DOM overlays and R3F scenes. */
export type EntryPhase = 'loading' | 'gate' | 'entered';

interface SceneState {
  /** Preloader -> sound gate -> entered. Persisted per browser session (sessionStorage 'hg:entered'). */
  phase: EntryPhase;
  /** null = not detected yet */
  webgl: boolean | null;
  reducedMotion: boolean;
  /** Hall: index of the series currently facing the camera. */
  activeSeriesIndex: number;
  /** Id of the artwork the camera is "looking closer" at (hall) or null. */
  focusedArtworkId: string | null;
  /** Normalised pointer in [-1,1] (x right, y up). Updated by overlays and canvases. */
  pointer: { x: number; y: number };
  setPhase: (p: EntryPhase) => void;
  setWebgl: (v: boolean) => void;
  setReducedMotion: (v: boolean) => void;
  setActiveSeriesIndex: (i: number) => void;
  setFocusedArtworkId: (id: string | null) => void;
  setPointer: (x: number, y: number) => void;
}

export const useSceneStore = create<SceneState>((set) => ({
  phase: 'loading',
  webgl: null,
  reducedMotion: false,
  activeSeriesIndex: 0,
  focusedArtworkId: null,
  pointer: { x: 0, y: 0 },
  setPhase: (phase) => set({ phase }),
  setWebgl: (webgl) => set({ webgl }),
  setReducedMotion: (reducedMotion) => set({ reducedMotion }),
  setActiveSeriesIndex: (activeSeriesIndex) => set({ activeSeriesIndex }),
  setFocusedArtworkId: (focusedArtworkId) => set({ focusedArtworkId }),
  setPointer: (x, y) => set({ pointer: { x, y } }),
}));
