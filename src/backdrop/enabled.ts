/**
 * Scenes offered in the picker. The integrator removes scenes here that are not ready.
 * Plain module (no 'use client'): the server root layout imports `sceneBootScript` from here.
 */
import { DEFAULT_SCENE, SCENE_STORAGE_KEY, type BackdropSceneId } from './contracts';

export const ENABLED_SCENES: BackdropSceneId[] = ['mountains', 'meadow', 'space'];

/** `id` when enabled, else DEFAULT_SCENE when enabled, else the first enabled scene. */
export function resolveEnabledScene(id: BackdropSceneId | null | undefined): BackdropSceneId {
  if (id && ENABLED_SCENES.includes(id)) return id;
  if (ENABLED_SCENES.includes(DEFAULT_SCENE)) return DEFAULT_SCENE;
  return ENABLED_SCENES[0] ?? DEFAULT_SCENE;
}

/** Inline <head> snippet (appended to themeBootScript) that sets data-scene before first paint. Mirrors hydrate(). */
export const sceneBootScript = `(function(){try{var d=document.documentElement;var en=${JSON.stringify(ENABLED_SCENES)};var s=null;try{s=localStorage.getItem('${SCENE_STORAGE_KEY}')}catch(e){}var q=new URLSearchParams(location.search).get('scene');if(en.indexOf(q)>=0)s=q;if(en.indexOf(s)<0)s=en.indexOf('${DEFAULT_SCENE}')>=0?'${DEFAULT_SCENE}':(en[0]||'${DEFAULT_SCENE}');d.dataset.scene=s}catch(e){}})();`;
