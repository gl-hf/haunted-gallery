/**
 * Light set: glassy, airy, minimal. Everything is synthesized and quiet;
 * the master limiter is a safety net, not part of the sound.
 */
import {
  createLayer,
  padLayer,
  rand,
  ropeCreakLayer,
  simpleGraph,
  windLayer,
  type AudioOut,
  type LayerFactory,
  type SfxFactory,
  type SfxVoice,
  type ToneModule,
} from './common';

// ---------------------------------------------------------------------------------------------
// Layers

/** Soft FM pad, Fmaj9 → Am7 → Cmaj7 → G6sus, with the occasional high glass note. */
export const createMusicLayer: LayerFactory = (Tone, out) =>
  padLayer(Tone, out, {
    voice: 'fm',
    chords: [
      ['F3', 'C4', 'E4', 'G4'],
      ['A3', 'C4', 'E4', 'G4'],
      ['C3', 'G3', 'B3', 'E4'],
      ['G3', 'D4', 'E4', 'A4'],
    ],
    detune: [0],
    volume: -20,
    cutoff: 2200,
    reverbDecay: 8,
    wet: 0.55,
    maxGain: 0.6,
    velocity: 0.3,
    sparkle: ['E5', 'G5', 'A5', 'C6', 'D6'],
  });

/** Room tone: pink noise, lowpassed ~400 Hz with a very slow drift, barely audible. */
export const createRoomLayer: LayerFactory = (Tone, out) =>
  createLayer(Tone, out, 0.06, () => {
    const noise = new Tone.Noise({ type: 'pink' });
    const lp = new Tone.Filter({ type: 'lowpass', frequency: 400, rolloff: -24 });
    const hp = new Tone.Filter({ type: 'highpass', frequency: 50 });
    const drift = new Tone.LFO({ frequency: 0.04, min: 320, max: 480 });
    drift.connect(lp.frequency);
    noise.chain(lp, hp);
    return simpleGraph(hp, [noise, drift], [noise, lp, hp, drift]);
  });

/** Soft airy wind. */
export const createWindLayer: LayerFactory = (Tone, out) =>
  windLayer(Tone, out, {
    noise: 'pink',
    lo: 450,
    hi: 1500,
    q: 0.8,
    rate: 0.07,
    gustRate: 0.11,
    gustMin: 0.3,
    maxGain: 0.07,
  });

/** Clothesline rope creak, light voicing: higher and softer (a taut line, not a floorboard). */
export const createLineCreakLayer: LayerFactory = (Tone, out) =>
  ropeCreakLayer(Tone, out, { pitch: [90, 180], band: [1000, 2000], highpass: 400, maxGain: 0.2 });

// ---------------------------------------------------------------------------------------------
// One-shots (reused voices unless noted)

/** Hover: tiny sine blip ~2.5 kHz, 30 ms. */
export const createUiShort: SfxFactory = (Tone, out) => {
  const synth = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.002, decay: 0.028, sustain: 0, release: 0.02 },
    volume: -28,
  }).connect(out);
  return {
    trigger(t, { intensity, rate }) {
      synth.triggerAttackRelease(2500 * rate * rand(0.98, 1.02), 0.03, t, 0.4 + 0.6 * intensity);
    },
    dispose: () => synth.dispose(),
  };
};

/** Glassy FM chime voice (shared by ui-long and logo). */
function glass(Tone: ToneModule, out: AudioOut, decay: number, volume: number, shimmer = false) {
  const reverb = new Tone.Reverb({ decay: 2.5, preDelay: 0.01, wet: 0.35 }).connect(out);
  const chorus = shimmer
    ? new Tone.Chorus({ frequency: 3, delayTime: 2, depth: 0.5, wet: 0.5 }).start().connect(reverb)
    : null;
  const synth = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: 3.01,
    modulationIndex: 1.6,
    oscillator: { type: 'sine' },
    modulation: { type: 'sine' },
    envelope: { attack: 0.004, decay, sustain: 0, release: decay },
    modulationEnvelope: { attack: 0.002, decay: decay * 0.4, sustain: 0, release: decay * 0.4 },
  });
  synth.maxPolyphony = 8;
  synth.volume.value = volume;
  synth.connect(chorus ?? reverb);
  return {
    synth,
    dispose() {
      synth.dispose();
      chorus?.dispose();
      reverb.dispose();
    },
  };
}

/** Toggle / view switch: two-note glassy chime (E6 then B6). */
export const createUiLong: SfxFactory = (Tone, out) => {
  const g = glass(Tone, out, 0.6, -26);
  return {
    trigger(t, { intensity, rate }) {
      const v = 0.35 + 0.5 * intensity;
      g.synth.triggerAttackRelease(1318.5 * rate, 0.08, t, v);
      g.synth.triggerAttackRelease(1975.5 * rate, 0.1, t + 0.085, v * 0.85);
    },
    dispose: () => g.dispose(),
  };
};

/** Logo hover: short shimmering chord, strummed upwards. */
export const createLogo: SfxFactory = (Tone, out) => {
  const g = glass(Tone, out, 1.1, -30, true);
  const notes = [659.3, 830.6, 987.8, 1244.5]; // E5 G#5 B5 D#6
  return {
    trigger(t, { intensity, rate }) {
      notes.forEach((f, i) => g.synth.triggerAttackRelease(f * rate, 0.12, t + i * 0.028, 0.3 + 0.4 * intensity));
    },
    dispose: () => g.dispose(),
  };
};

/** Click a painting: soft woody tick. */
export const createClick: SfxFactory = (Tone, out) => {
  const hp = new Tone.Filter({ type: 'highpass', frequency: 180 }).connect(out);
  const synth = new Tone.MembraneSynth({
    pitchDecay: 0.008,
    octaves: 2,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.001, decay: 0.07, sustain: 0, release: 0.04 },
    volume: -18,
  }).connect(hp);
  return {
    trigger(t, { intensity, rate }) {
      synth.triggerAttackRelease(330 * rate, 0.05, t, 0.4 + 0.5 * intensity);
    },
    dispose() {
      synth.dispose();
      hp.dispose();
    },
  };
};

/** Text appearing: very quiet high tick. */
export const createText: SfxFactory = (Tone, out) => {
  const synth = new Tone.Synth({
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.001, decay: 0.012, sustain: 0, release: 0.01 },
    volume: -36,
  }).connect(out);
  return {
    trigger(t, { intensity, rate }) {
      synth.triggerAttackRelease(4200 * rate * rand(0.97, 1.03), 0.012, t, 0.3 + 0.5 * intensity);
    },
    dispose: () => synth.dispose(),
  };
};

/**
 * Airy whoosh: pink noise through a bandpass that sweeps up (enter) or down (leave),
 * plus a low sine swell that glides the same way.
 */
function createWhoosh(Tone: ToneModule, out: AudioOut, direction: 'up' | 'down'): SfxVoice {
  const reverb = new Tone.Reverb({ decay: 2, preDelay: 0.02, wet: 0.3 }).connect(out);
  const band = new Tone.Filter({ type: 'bandpass', frequency: 600, Q: 1.2 }).connect(reverb);
  const noise = new Tone.NoiseSynth({
    noise: { type: 'pink' },
    envelope: { attack: 0.35, decay: 0.35, sustain: 0, release: 0.4 },
    volume: -20,
  }).connect(band);
  const swell = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.45, decay: 0.4, sustain: 0, release: 0.5 },
    volume: -22,
  }).connect(reverb);
  const up = direction === 'up';
  return {
    trigger(t, { intensity, rate }) {
      const dur = 0.8;
      const [f0, f1] = up ? [300, 4200] : [3600, 260];
      band.frequency.cancelScheduledValues(t);
      band.frequency.setValueAtTime(f0 * rate, t);
      band.frequency.exponentialRampToValueAtTime(f1 * rate, t + dur);
      noise.triggerAttackRelease(dur * 0.6, t, 0.4 + 0.6 * intensity);
      const [s0, s1] = up ? [98, 147] : [147, 98]; // G2 ↔ D3
      swell.triggerAttackRelease(s0 * rate, dur * 0.6, t, 0.3 + 0.4 * intensity);
      swell.frequency.exponentialRampToValueAtTime(s1 * rate, t + dur);
    },
    dispose() {
      noise.dispose();
      swell.dispose();
      band.dispose();
      reverb.dispose();
    },
  };
}

export const createEnter: SfxFactory = (Tone, out) => createWhoosh(Tone, out, 'up');
export const createLeave: SfxFactory = (Tone, out) => createWhoosh(Tone, out, 'down');

