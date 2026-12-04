'use client';
/**
 * CONTRACT: selected scene backdrop + live values shared between the hall, the backdrop host and the sound engine.
 * `<html data-scene>` always mirrors `scene` (the boot script sets it before first paint).
 */
import { create } from 'zustand';
import { DEFAULT_SCENE, SCENE_STORAGE_KEY, isSceneId, type AudioSourceHint, type BackdropSceneId } from '@/backdrop/contracts';

interface BackdropState {
  scene: BackdropSceneId;
  /** Visitor's choice from the picker. Persisted to localStorage `hg:scene`. */
  setScene: (scene: BackdropSceneId) => void;
  /** Reads localStorage (+ `?scene=` override, not persisted). */
  hydrate: () => void;
  /** true while a backdrop is visible behind the current page (hall / clothesline). */
  visible: boolean;
  setVisible: (v: boolean) => void;
}

/**
 * Mutable per-frame values (not React state; never subscribe to these). The hall writes `pan` from its yaw;
 * the backdrop host writes `source` for the sound engine.
 */
export const backdropLive: { pan: number; source: AudioSourceHint | null } = { pan: 0, source: null };

function writeDom(scene: BackdropSceneId) {
  if (typeof document !== 'undefined') document.documentElement.dataset.scene = scene;
}

export const useBackdropStore = create<BackdropState>((set) => ({
  scene: DEFAULT_SCENE,
  visible: false,
  setScene: (scene) => {
    try {
      localStorage.setItem(SCENE_STORAGE_KEY, scene);
    } catch {
      /* storage blocked: choice lasts for this page only */
    }
    writeDom(scene);
    set({ scene });
  },
  hydrate: () => {
    let scene: BackdropSceneId = DEFAULT_SCENE;
    try {
      const stored = localStorage.getItem(SCENE_STORAGE_KEY);
      if (isSceneId(stored)) scene = stored;
    } catch {
      /* ignore */
    }
    const q = new URLSearchParams(window.location.search).get('scene');
    if (isSceneId(q)) scene = q;
    writeDom(scene);
    set({ scene });
  },
  setVisible: (visible) => set({ visible }),
}));

/** Inline <head> snippet (appended to themeBootScript) that sets data-scene before first paint. */
export const sceneBootScript = `(function(){try{var d=document.documentElement;var s=null;try{s=localStorage.getItem('${SCENE_STORAGE_KEY}')}catch(e){}var q=new URLSearchParams(location.search).get('scene');if(q)s=q;if(s!=='mountains'&&s!=='meadow'&&s!=='space')s='${DEFAULT_SCENE}';d.dataset.scene=s}catch(e){}})();`;
