/**
 * Haunted set: low drone, darker wind, a detuned pad, and the ghost effects.
 * Kept quiet and soft-edged; nothing harsh or jump-scary.
 */
import {
  createLayer,
  curve,
  hann,
  MAX_SHOTS,
  padLayer,
  pick,
  rand,
  ropeCreakLayer,
  ShotPool,
  simpleGraph,
  windLayer,
  type LayerFactory,
  type SfxFactory,
} from './common';

// ---------------------------------------------------------------------------------------------
// Layers

/**
 * Drone: detuned sawtooth (55 Hz) + sine (82.4 Hz) through a slowly breathing lowpass,
 * filtered brown noise underneath, a subtle tremolo over everything.
 */
export const createDroneLayer: LayerFactory = (Tone, out) =>
  createLayer(Tone, out, 0.3, () => {
    const lp = new Tone.Filter({ type: 'lowpass', frequency: 260, Q: 1.5, rolloff: -24 });
    const breathe = new Tone.LFO({ frequency: 0.035, min: 150, max: 480 });
    const tremolo = new Tone.Tremolo({ frequency: 3.2, depth: 0.14, spread: 40 }).start();
    const low = new Tone.Oscillator({ type: 'sawtooth', frequency: 55, detune: -6, volume: -14 });
    const fifth = new Tone.Oscillator({ type: 'sine', frequency: 82.4, detune: 5, volume: -8 });
    const noise = new Tone.Noise({ type: 'brown', volume: -16 });
    const noiseLp = new Tone.Filter({ type: 'lowpass', frequency: 220 });
    breathe.connect(lp.frequency);
    low.connect(lp);
    fifth.connect(lp);
    lp.connect(tremolo);
    noise.chain(noiseLp, tremolo);
    return simpleGraph(
      tremolo,
      [low, fifth, noise, breathe],
      [low, fifth, noise, noiseLp, breathe, lp, tremolo],
    );
  });

/** Darker, gustier wind. */
export const createHauntedWindLayer: LayerFactory = (Tone, out) =>
  windLayer(Tone, out, {
    noise: 'pink',
    lo: 250,
    hi: 950,
    q: 1.4,
    rate: 0.05,
    gustRate: 0.17,
    gustMin: 0.15,
    maxGain: 0.1,
  });

/** The music pad, lowered and detuned: two AM pads ±cents apart beat slowly, minor chords. */
export const createHauntedMusicLayer: LayerFactory = (Tone, out) =>
  padLayer(Tone, out, {
    voice: 'am',
    chords: [
      ['A2', 'E3', 'C4', 'G4'],
      ['F2', 'C3', 'A3', 'E4'],
      ['D3', 'A3', 'C4', 'F4'],
      ['E2', 'B2', 'G#3', 'D4'],
    ],
    detune: [-14, 9],
    volume: -24,
    cutoff: 900,
    reverbDecay: 10,
    wet: 0.6,
    maxGain: 0.5,
    velocity: 0.28,
  });

/** Clothesline rope creak, haunted voicing: lower and louder than the light one. */
export const createLineCreakLayer: LayerFactory = (Tone, out) =>
  ropeCreakLayer(Tone, out, { pitch: [45, 95], band: [600, 1250], highpass: 220, maxGain: 0.42 });

// ---------------------------------------------------------------------------------------------
// One-shots

/**
 * Floorboard creak (per shot, 300–600 ms): a sawtooth/square with a jittery rising pitch curve
 * through a wooden bandpass (700–1400 Hz), with an irregular stick-slip amplitude.
 * `rate` scales the pitch.
 */
export const createCreak: SfxFactory = (Tone, out) => {
  const pool = new ShotPool();
  return {
    trigger(t, { intensity, rate, pan }) {
      if (pool.size >= MAX_SHOTS) return;
      const dur = rand(0.3, 0.6);
      const base = rand(85, 125) * rate;
      const osc = new Tone.Oscillator({ type: Math.random() < 0.5 ? 'sawtooth' : 'square', frequency: base });
      const hp = new Tone.Filter({ type: 'highpass', frequency: 350 });
      const bandHz = rand(700, 1400);
      const body = new Tone.Filter({ type: 'bandpass', frequency: bandHz, Q: 7 });
      const amp = new Tone.Gain(0);
      const panner = new Tone.Panner(pan ?? rand(-0.3, 0.3));
      osc.chain(hp, body, amp, panner, out);

      const rise = rand(1.15, 1.45);
      osc.frequency.setValueCurveAtTime(
        curve(24, (x) => base * (1 + (rise - 1) * x) * rand(0.94, 1.06)),
        t,
        dur,
      );
      body.frequency.setValueAtTime(bandHz, t);
      body.frequency.linearRampToValueAtTime(bandHz * 1.2, t + dur);
      const peak = 0.55 * (0.4 + 0.6 * intensity);
      amp.gain.setValueCurveAtTime(
        curve(32, (x, i) => (i === 0 || i === 31 ? 0 : hann(x) ** 0.5 * rand(0.2, 1) * peak)),
        t,
        dur,
      );
      osc.start(t).stop(t + dur + 0.02);
      pool.track([osc, hp, body, amp, panner], dur + 0.3);
    },
    dispose: () => pool.dispose(),
  };
};

/** Formant-ish vowel targets (F1-ish, F2-ish) used as moving bandpass centres. */
const VOWELS: ReadonlyArray<readonly [number, number]> = [
  [800, 1200],
  [400, 2300],
  [600, 1000],
  [300, 2600],
  [500, 1700],
];

/**
 * Whisper (per shot, ~1.2 s): white noise through two formant-like moving bandpasses plus a
 * little sibilance, amplitude flutter shaped into syllables, panned across the stereo field.
 */
export const createWhisper: SfxFactory = (Tone, out) => {
  const pool = new ShotPool();
  return {
    trigger(t, { intensity, rate, pan: at }) {
      if (pool.size >= MAX_SHOTS) return;
      const dur = 1.2;
      // Drifts from one side across the centre; starts on the requested side if given.
      const side = at !== null ? (at < 0 ? -1 : 1) : Math.random() < 0.5 ? -1 : 1;
      const noise = new Tone.Noise({ type: 'white' });
      const hp = new Tone.Filter({ type: 'highpass', frequency: 250 });
      const f1 = new Tone.Filter({ type: 'bandpass', frequency: 700 * rate, Q: 5 });
      const f2 = new Tone.Filter({ type: 'bandpass', frequency: 1800 * rate, Q: 6 });
      const hiss = new Tone.Filter({ type: 'bandpass', frequency: 5200, Q: 2 });
      const hissGain = new Tone.Gain(0.25);
      const mix = new Tone.Gain(0);
      const pan = new Tone.Panner(side * 0.7);
      noise.connect(hp);
      hp.fan(f1, f2, hiss);
      f1.connect(mix);
      f2.connect(mix);
      hiss.chain(hissGain, mix);
      mix.chain(pan, out);

      const steps = 5;
      const path = Array.from({ length: steps }, () => pick(VOWELS));
      const glide = (k: 0 | 1) =>
        curve(16, (x) => {
          const p = x * (steps - 1);
          const i = Math.min(steps - 2, Math.floor(p));
          const a = path[i][k];
          const b = path[i + 1][k];
          return (a + (b - a) * (p - i)) * rate;
        });
      f1.frequency.setValueCurveAtTime(glide(0), t, dur);
      f2.frequency.setValueCurveAtTime(glide(1), t, dur);

      const syllables = Math.round(rand(3, 5));
      const peak = 1.4 * (0.4 + 0.6 * intensity);
      mix.gain.setValueCurveAtTime(
        curve(48, (x, i) =>
          i === 0 || i === 47
            ? 0
            : hann(x) ** 0.4 * (0.3 + 0.7 * Math.abs(Math.sin(Math.PI * syllables * x))) * rand(0.75, 1) * peak,
        ),
        t,
        dur,
      );
      pan.pan.setValueAtTime(side * 0.7, t);
      pan.pan.linearRampToValueAtTime(-side * 0.3, t + dur);

      noise.start(t).stop(t + dur + 0.02);
      pool.track([noise, hp, f1, f2, hiss, hissGain, mix, pan], dur + 0.3);
    },
    dispose: () => pool.dispose(),
  };
};

/** Ghost giggle: 3–4 quick descending sine chirps with vibrato. */
export const createGiggle: SfxFactory = (Tone, out) => {
  const reverb = new Tone.Reverb({ decay: 2.2, preDelay: 0.02, wet: 0.35 }).connect(out);
  const panner = new Tone.Panner(0).connect(reverb);
  const vibrato = new Tone.Vibrato({ frequency: 7, depth: 0.25, wet: 1 }).connect(panner);
  const synth = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.008, decay: 0.07, sustain: 0.2, release: 0.05 },
    volume: -24,
  }).connect(vibrato);
  return {
    trigger(t, { intensity, rate, pan }) {
      // Panned toward the ghost's screen side (requirement 8.5); a random side otherwise.
      panner.pan.setValueAtTime(pan ?? rand(-0.6, 0.6), t);
      const chirps = Math.random() < 0.5 ? 3 : 4;
      const top = rand(1150, 1350) * rate;
      for (let i = 0; i < chirps; i++) {
        const start = t + i * rand(0.11, 0.14);
        const f = top * 0.86 ** i;
        synth.triggerAttackRelease(f * 1.2, 0.08, start, (0.35 + 0.5 * intensity) * (1 - i * 0.12));
        synth.frequency.exponentialRampToValueAtTime(f * 0.9, start + 0.09);
      }
    },
    dispose() {
      synth.dispose();
      vibrato.dispose();
      panner.dispose();
      reverb.dispose();
    },
  };
};

/** Ghost caught: quick ascending glassy sparkle with a soft echo. */
export const createCatch: SfxFactory = (Tone, out) => {
  const reverb = new Tone.Reverb({ decay: 3, preDelay: 0.01, wet: 0.4 }).connect(out);
  const echo = new Tone.FeedbackDelay({ delayTime: 0.12, feedback: 0.3, wet: 0.25 }).connect(reverb);
  const synth = new Tone.PolySynth(Tone.FMSynth, {
    harmonicity: 3.01,
    modulationIndex: 2,
    oscillator: { type: 'sine' },
    modulation: { type: 'sine' },
    envelope: { attack: 0.003, decay: 0.35, sustain: 0, release: 0.4 },
    modulationEnvelope: { attack: 0.002, decay: 0.15, sustain: 0, release: 0.2 },
  });
  synth.maxPolyphony = 10;
  synth.volume.value = -26;
  synth.connect(echo);
  const notes = [1046.5, 1318.5, 1568, 1975.5, 2349.3]; // C6 E6 G6 B6 D7
  return {
    trigger(t, { intensity, rate }) {
      notes.forEach((f, i) => synth.triggerAttackRelease(f * rate, 0.06, t + i * 0.045, 0.3 + 0.5 * intensity));
    },
    dispose() {
      synth.dispose();
      echo.dispose();
      reverb.dispose();
    },
  };
};

/** Secret unlocked: an A major swell whose third sinks to minor halfway through. */
export const createUnlock: SfxFactory = (Tone, out) => {
  const reverb = new Tone.Reverb({ decay: 6, preDelay: 0.04, wet: 0.5 }).connect(out);
  const synth = new Tone.PolySynth(Tone.AMSynth, {
    harmonicity: 1.5,
    oscillator: { type: 'sine' },
    modulation: { type: 'triangle' },
    envelope: { attack: 0.8, decay: 0.5, sustain: 0.8, release: 2.5 },
    modulationEnvelope: { attack: 1, decay: 0.5, sustain: 0.6, release: 2 },
  });
  synth.maxPolyphony = 8;
  synth.volume.value = -20;
  synth.connect(reverb);
  return {
    trigger(t, { intensity, rate }) {
      const v = 0.3 + 0.4 * intensity;
      const hz = (n: number) => 220 * 2 ** (n / 12) * rate; // semitones from A3
      synth.triggerAttackRelease([hz(0), hz(7), hz(12)], 3.6, t, v);
      synth.triggerAttackRelease(hz(4), 1.6, t, v); // C#4 (major)
      synth.triggerAttackRelease(hz(3), 2, t + 1.5, v); // C4 (minor)
    },
    dispose() {
      synth.dispose();
      reverb.dispose();
    },
  };
};
