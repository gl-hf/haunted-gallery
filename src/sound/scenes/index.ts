import type { BackdropSceneId } from '@/backdrop/contracts';
import type { SceneFactory } from './kit';
import { createMeadowScene } from './meadow';
import { createMountainsScene } from './mountains';
import { createSpaceScene } from './space';

/** Scene soundscape per backdrop scene. Loaded with the engine (after opt-in), built lazily per scene. */
export const SCENE_PATCHES: Record<BackdropSceneId, SceneFactory> = {
  mountains: createMountainsScene,
  meadow: createMeadowScene,
  space: createSpaceScene,
};

export type { SceneFactory, SceneOuts, SceneVoice } from './kit';
