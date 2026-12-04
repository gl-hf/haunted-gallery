/**
 * The live audio graph. Loaded with a dynamic import by SoundManager.enable(), together with
 * Tone itself, so none of this is in the first-load bundle.
 *
 *   sfx ─────────────┐
 *   ambient ─────────┼─> master (Gain: mute / pause) ─> Limiter(-1 dB) ─> destination
 *   music ─> duck ───┘
 */
import type * as ToneNS from 'tone';
import type { AudioSourceHint, BackdropSceneId } from '@/backdrop/contracts';
import { LAYERS, type Bus, type LayerKey } from './layers';
import { LAYER_PATCHES, SFX_PATCHES, type ToneModule } from './patches';
import type { LayerVoice, ShotParams, SfxVoice } from './patches/common';
import { SCENE_PATCHES, type SceneOuts, type SceneVoice } from './scenes';
import { SCENE_DISPOSE_MARGIN_S } from './scenes/policy';
import type { SfxId } from './types';

export const DUCK_DB = -9;
/** Requirement 9.6 (immersive-scene): duck over 300 ms. */
export const DUCK_IN_S = 0.3;
export const DUCK_OUT_S = 0.8;
export const MUSIC_BPM = 60;
export const MUSIC_BUS_GAIN = 2.2;
export const AMBIENT_BUS_GAIN = 2.5;
/** Scene soundscape levels are set inside the patches (beds ≈ −30 dBFS); the bus is unity. */
export const SCENE_BUS_GAIN = 1;
/** Shared scene reverb: generated impulse (Tone.Reverb, no IR file), used as a send. */
export const SCENE_REVERB_DECAY_S = 3.5;
/** Send from the scene bus into the reverb (≈ wet 0.3 over a full dry signal). */
export const SCENE_REVERB_SEND = 0.3;

export interface EngineInit {
  /** initial master gain (0 when muted/paused) */
  master: number;
  ducked: boolean;
  /** initial scene variant (haunted theme = night) */
  night?: boolean;
}

export interface SceneDebug {
  id: BackdropSceneId | null;
  night: boolean;
  /** scenes still fading out (disposed after the fade) */
  fading: number;
  /** last applied source targets of the active scene, null if it has no positional source */
  pan: number | null;
  proximity: number | null;
  lastShot: string | null;
}

export interface Engine {
  play(id: SfxId, params: ShotParams): void;
  setLayer(key: LayerKey, level: number, seconds: number): void;
  setMaster(gain: number, seconds: number): void;
  setDuck(on: boolean): void;
  /** true while the AudioContext is actually producing sound. */
  isRunning(): boolean;
  /** 'running' | 'suspended' | 'closed' | 'interrupted' (Safari). */
  contextState(): string;
  /** Called when the browser changes the context state (suspend by OS, device switch...). */
  onStateChange(listener: () => void): () => void;
  /** Live values for the dev overlay: current gain of master/duck/buses and RMS meters (dBFS). */
  debug(): EngineDebug;
  /** Resume a context the browser suspended (device change, OS audio interruption). Call from a gesture. */
  resume(): Promise<void>;
  /** Crossfade to a scene soundscape (null = none). The new scene is built now; the old one is disposed after the fade. */
  setScene(id: BackdropSceneId | null, seconds: number): void;
  /** Day / night variant of the scene soundscapes. */
  setSceneNight(night: boolean, seconds: number): void;
  /** Positional source of the active scene (cheap; no node creation). */
  setSceneSource(hint: AudioSourceHint | null): void;
  /** Fire one random one-shot of the active scene; returns its id (null when no scene). */
  sceneOneShot(r: number): string | null;
  /** Fade out quickly, then dispose every node. */
  dispose(): void;
}

export interface EngineDebug {
  state: string;
  currentTime: number;
  /** linear gain values right now (not targets) */
  master: number;
  duckDb: number;
  buses: Record<Bus, number>;
  /** RMS level per bus and at the output, dBFS (−Infinity = silence). Meters are created on first call. */
  meters: Record<Bus | 'out', number>;
  layers: number;
  voices: number;
  scene: SceneDebug;
}

const DISPOSE_FADE_S = 0.08;

export function createEngine(Tone: ToneModule, init: EngineInit): Engine {
  const limiter = new Tone.Limiter(-1).toDestination();
  const master = new Tone.Gain(init.master).connect(limiter);
  const duck = new Tone.Volume(init.ducked ? DUCK_DB : 0).connect(master);
  const buses: Record<Bus, ToneNS.Gain> = {
    // Beds measured at about −43 dBFS on the first pass, too quiet to hear on laptop speakers; +8 dB here.
    // The limiter (−1 dB) still guards the peaks of the one-shots on top.
    music: new Tone.Gain(MUSIC_BUS_GAIN).connect(duck),
    ambient: new Tone.Gain(AMBIENT_BUS_GAIN).connect(master),
    sfx: new Tone.Gain(0.9).connect(master),
    scene: new Tone.Gain(SCENE_BUS_GAIN).connect(master),
  };

  // Scene soundscapes: one shared reverb (built with the first scene), fed by a send from the scene bus and by
  // the scenes' "far" outputs (distant one-shots).
  let sceneFx: (SceneOuts & { nodes: ToneNS.ToneAudioNode[] }) | null = null;
  const ensureSceneFx = (): SceneOuts => {
    if (sceneFx) return sceneFx;
    const reverb = new Tone.Reverb({ decay: SCENE_REVERB_DECAY_S, preDelay: 0.03, wet: 1 }).connect(master);
    const send = new Tone.Gain(SCENE_REVERB_SEND).connect(reverb);
    buses.scene.connect(send);
    const far = new Tone.Gain(SCENE_BUS_GAIN).connect(reverb);
    sceneFx = { dry: buses.scene, far, nodes: [reverb, send, far] };
    return sceneFx;
  };
  let activeScene: { id: BackdropSceneId; voice: SceneVoice } | null = null;
  const fadingScenes = new Map<SceneVoice, ReturnType<typeof setTimeout>>();
  let sceneNight = init.night ?? false;
  let sceneHint: AudioSourceHint | null = null;
  const hintCopy: AudioSourceHint = { pan: 0, proximity: 0 };
  let lastShot: string | null = null;

  const transport = Tone.getTransport();
  transport.bpm.value = MUSIC_BPM;
  transport.start();

  const voices = new Map<SfxId, SfxVoice>();
  const layers = new Map<LayerKey, LayerVoice>();
  let disposed = false;
  // Dev overlay meters: built lazily so normal visitors pay nothing.
  let meters: Record<Bus | 'out', ToneNS.Meter> | null = null;
  const ensureMeters = () => {
    if (meters) return meters;
    const make = (node: ToneNS.ToneAudioNode) => {
      const m = new Tone.Meter({ smoothing: 0.6 });
      node.connect(m);
      return m;
    };
    meters = {
      music: make(buses.music),
      ambient: make(buses.ambient),
      sfx: make(buses.sfx),
      scene: make(buses.scene),
      out: make(limiter),
    };
    return meters;
  };
  const rawContext = () => Tone.getContext().rawContext as unknown as BaseAudioContext;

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
    isRunning() {
      return !disposed && Tone.getContext().state === 'running';
    },
    contextState() {
      return Tone.getContext().state;
    },
    onStateChange(listener) {
      const ctx = rawContext();
      if (!ctx || typeof ctx.addEventListener !== 'function') return () => {};
      ctx.addEventListener('statechange', listener);
      return () => ctx.removeEventListener('statechange', listener);
    },
    async resume() {
      if (disposed || Tone.getContext().state === 'running') return;
      await Tone.start();
      // A context the OS suspended can come back with the Transport stalled; make sure it runs.
      if (transport.state !== 'started') transport.start();
    },
    setScene(id, seconds) {
      if (disposed || (activeScene?.id ?? null) === id) return;
      const ramp = Math.max(0.05, seconds);
      if (activeScene) {
        const old = activeScene.voice;
        old.setLevel(0, ramp);
        fadingScenes.set(
          old,
          setTimeout(
            () => {
              fadingScenes.delete(old);
              old.dispose();
            },
            (ramp + SCENE_DISPOSE_MARGIN_S) * 1000,
          ),
        );
      }
      activeScene = null;
      if (id) {
        const voice = SCENE_PATCHES[id](Tone, ensureSceneFx(), { night: sceneNight });
        voice.setSource(sceneHint);
        voice.setLevel(1, ramp);
        activeScene = { id, voice };
      }
    },
    setSceneNight(night, seconds) {
      if (disposed) return;
      sceneNight = night;
      activeScene?.voice.setNight(night, seconds);
    },
    setSceneSource(hint) {
      if (disposed) return;
      if (hint) {
        hintCopy.pan = hint.pan;
        hintCopy.proximity = hint.proximity;
        sceneHint = hintCopy;
      } else {
        sceneHint = null;
      }
      activeScene?.voice.setSource(sceneHint);
    },
    sceneOneShot(r) {
      if (disposed || !activeScene) return null;
      lastShot = activeScene.voice.oneShot(r);
      return lastShot;
    },
    debug() {
      const m = ensureMeters();
      const level = (meter: ToneNS.Meter) => {
        const v = meter.getValue();
        return typeof v === 'number' ? v : Math.max(...v);
      };
      return {
        state: Tone.getContext().state,
        currentTime: Tone.now(),
        master: master.gain.value,
        duckDb: duck.volume.value,
        buses: {
          music: buses.music.gain.value,
          ambient: buses.ambient.gain.value,
          sfx: buses.sfx.gain.value,
          scene: buses.scene.gain.value,
        },
        meters: {
          music: level(m.music),
          ambient: level(m.ambient),
          sfx: level(m.sfx),
          scene: level(m.scene),
          out: level(m.out),
        },
        layers: layers.size,
        voices: voices.size,
        scene: {
          id: activeScene?.id ?? null,
          night: sceneNight,
          fading: fadingScenes.size,
          pan: activeScene?.voice.source?.pan ?? null,
          proximity: activeScene?.voice.source?.proximity ?? null,
          lastShot,
        },
      };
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
          for (const [voice, timer] of fadingScenes) {
            clearTimeout(timer);
            voice.dispose();
          }
          fadingScenes.clear();
          activeScene?.voice.dispose();
          activeScene = null;
          sceneFx?.nodes.forEach((n) => n.dispose());
          sceneFx = null;
          Object.values(buses).forEach((b) => b.dispose());
          duck.dispose();
          if (meters) Object.values(meters).forEach((m) => m.dispose());
          master.dispose();
          limiter.dispose();
        },
        (DISPOSE_FADE_S + 0.04) * 1000,
      );
    },
  };
}
