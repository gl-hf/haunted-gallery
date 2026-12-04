/** Lazy scene modules: each scene is its own chunk, loaded only when selected. */
import type { BackdropSceneId, BackdropSceneModule } from './contracts';

export function loadSceneModule(id: BackdropSceneId): Promise<BackdropSceneModule> {
  switch (id) {
    case 'mountains':
      return import('./scenes/mountains').then((m) => m.mountainsScene);
    case 'meadow':
      return import('./scenes/meadow').then((m) => m.meadowScene);
    case 'space':
      return import('./scenes/space').then((m) => m.spaceScene);
  }
}
