/**
 * The live audio graph. Loaded with a dynamic import by SoundManager.enable(), together with
 * Tone itself, so none of this is in the first-load bundle.
 *
 *   sfx ─────────────┐
 *   ambient ─────────┼─> master (Gain: mute / pause) ─> Limiter(-1 dB) ─> destination
 *   music ─> duck ───┘
 */
import type * as ToneNS from 'tone';
import { LAYERS, type Bus, type LayerKey } from './layers';
import { LAYER_PATCHES, SFX_PATCHES, type ToneModule } from './patches';
import type { LayerVoice, ShotParams, SfxVoice } from './patches/common';
import type { SfxId } from './types';

export const DUCK_DB = -9;
/** Requirement 9.6 (immersive-scene): duck over 300 ms. */
export const DUCK_IN_S = 0.3;
export const DUCK_OUT_S = 0.8;
export const MUSIC_BPM = 60;

export interface EngineInit {
  /** initial master gain (0 when muted/paused) */
  master: number;
  ducked: boolean;
}

export interface Engine {
  play(id: SfxId, params: ShotParams): void;
  setLayer(key: LayerKey, level: number, seconds: number): void;
  setMaster(gain: number, seconds: number): void;
  setDuck(on: boolean): void;
  /** Fade out quickly, then dispose every node. */
  dispose(): void;
}

const DISPOSE_FADE_S = 0.08;

export function createEngine(Tone: ToneModule, init: EngineInit): Engine {
  const limiter = new Tone.Limiter(-1).toDestination();
  const master = new Tone.Gain(init.master).connect(limiter);
  const duck = new Tone.Volume(init.ducked ? DUCK_DB : 0).connect(master);
  const buses: Record<Bus, ToneNS.Gain> = {
    music: new Tone.Gain(0.9).connect(duck),
    ambient: new Tone.Gain(1).connect(master),
    sfx: new Tone.Gain(0.9).connect(master),
  };

  const transport = Tone.getTransport();
  transport.bpm.value = MUSIC_BPM;
  transport.start();

  const voices = new Map<SfxId, SfxVoice>();
  const layers = new Map<LayerKey, LayerVoice>();
  let disposed = false;

  return {
    play(id, params) {
      if (disposed) return;
      let voice = voices.get(id);
      if (!voice) {
        voice = SFX_PATCHES[id](Tone, buses.sfx);
        voices.set(id, voice);
      }
      voice.trigger(Tone.now(), params);
    },
    setLayer(key, level, seconds) {
      if (disposed) return;
      let layer = layers.get(key);
      if (!layer) {
        if (level <= 0) return; // lazy: never build a silent layer
        layer = LAYER_PATCHES[key](Tone, buses[LAYERS[key].bus]);
        layers.set(key, layer);
      }
      layer.setLevel(level, seconds);
    },
    setMaster(gain, seconds) {
      if (!disposed) master.gain.rampTo(gain, seconds);
    },
    setDuck(on) {
      if (!disposed) duck.volume.rampTo(on ? DUCK_DB : 0, on ? DUCK_IN_S : DUCK_OUT_S);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      master.gain.rampTo(0, DISPOSE_FADE_S);
      setTimeout(
        () => {
          transport.stop();
          transport.cancel();
          for (const v of voices.values()) v.dispose();
          for (const l of layers.values()) l.dispose();
          voices.clear();
          layers.clear();
          Object.values(buses).forEach((b) => b.dispose());
          duck.dispose();
          master.dispose();
          limiter.dispose();
        },
        (DISPOSE_FADE_S + 0.04) * 1000,
      );
    },
  };
}
