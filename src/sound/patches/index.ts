import type { SfxId } from '../types';
import type { LayerKey } from '../layers';
import type { LayerFactory, SfxFactory } from './common';
import * as haunted from './haunted';
import * as light from './light';

export const SFX_PATCHES: Record<SfxId, SfxFactory> = {
  'ui-short': light.createUiShort,
  'ui-long': light.createUiLong,
  click: light.createClick,
  enter: light.createEnter,
  leave: light.createLeave,
  text: light.createText,
  logo: light.createLogo,
  creak: haunted.createCreak,
  whisper: haunted.createWhisper,
  giggle: haunted.createGiggle,
  catch: haunted.createCatch,
  unlock: haunted.createUnlock,
};

export const LAYER_PATCHES: Record<LayerKey, LayerFactory> = {
  'music:light': light.createMusicLayer,
  'music:haunted': haunted.createHauntedMusicLayer,
  room: light.createRoomLayer,
  'wind:light': light.createWindLayer,
  'wind:haunted': haunted.createHauntedWindLayer,
  drone: haunted.createDroneLayer,
  'line-creak:light': light.createLineCreakLayer,
  'line-creak:haunted': haunted.createLineCreakLayer,
};

export type { LayerFactory, SfxFactory, ToneModule } from './common';
