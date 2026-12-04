/**
 * MEADOW: breeze in the grass + a faint insect hum, the sheep flock munching as positional source,
 * one-shots: sheep bleats (sometimes two sheep answering), songbirds, a distant cowbell.
 * Night: darker, slower breeze, crickets instead of the insect hum, owl hoots, a sleepy bleat now and then.
 */
import { curve, MAX_SHOTS, pick, rand, ShotPool } from '../patches/common';
import {
  birdShot,
  createSceneVoice,
  cricketsLayer,
  owlShot,
  sourceChain,
  windBed,
  type SceneFactory,
  type SceneSpec,
  type ShotFactory,
} from './kit';
import type { SourceCurve } from './policy';

export const FLOCK_CURVE: SourceCurve = { baseCutoff: 1200, spanCutoff: 6000, minGain: 0.1 };
/** Munching at proximity 1: about −29 dBFS (a texture, not a feature). */
export const FLOCK_MAX_GAIN = 0.25;
const INSECT_GAIN = 0.02;

/**
 * Sheep bleat "baa": a sawtooth at 180–300 Hz with the sheep's quaver (pitch vibrato + tremolo at the same
 * ~7 Hz rate) through a formant pair gliding from /æ/ (F1 700, F2 1900) to /a/ (F1 880, F2 1250) plus a weak
 * nasal third formant. Pitch scoops up at the start and drops at the end; 0.6–1.1 s.
 */
const bleatShot: ShotFactory = (Tone, outs) => {
  const pool = new ShotPool();
  const bleat = (t: number, f0: number, dur: number, side: number, vel: number) => {
    const rate = rand(6.2, 8.2);
    const osc = new Tone.Oscillator({ type: 'sawtooth', frequency: f0 });
    const vib = new Tone.LFO({ frequency: rate, min: -60, max: 60 });
    const trem = new Tone.Gain(0.8);
    const tremLfo = new Tone.LFO({ frequency: rate, min: 0.5, max: 1, phase: 90 });
    const f1 = new Tone.Filter({ type: 'bandpass', frequency: 700, Q: 4 });
    const f2 = new Tone.Filter({ type: 'bandpass', frequency: 1900, Q: 6 });
    const f2g = new Tone.Gain(0.75);
    const f3 = new Tone.Filter({ type: 'bandpass', frequency: 2900, Q: 8 });
    const f3g = new Tone.Gain(0.3);
    const amp = new Tone.Gain(0);
    const pan = new Tone.Panner(side);
    const far = new Tone.Gain(0.45).connect(outs.far);
    vib.connect(osc.detune);
    tremLfo.connect(trem.gain);
    osc.connect(trem);
    trem.fan(f1, f2, f3);
    f1.connect(amp);
    f2.chain(f2g, amp);
    f3.chain(f3g, amp);
    amp.chain(pan, outs.dry);
    pan.connect(far);

    osc.frequency.setValueCurveAtTime(
      curve(24, (x) => f0 * (x < 0.12 ? 0.88 + x : x > 0.78 ? 1 - 0.7 * (x - 0.78) : 1)),
      t,
      dur,
    );
    const vowel = (a: number, b: number) => curve(12, (x) => a + (b - a) * Math.min(1, Math.max(0, (x - 0.15) / 0.6)));
    f1.frequency.setValueCurveAtTime(vowel(700, 880), t, dur);
    f2.frequency.setValueCurveAtTime(vowel(1900, 1250), t, dur);
    // 0.5 (was 0.7): the formant sum of a full-scale sawtooth reaches ≈ 0.35, so 0.7 sat right at −14 dBFS peak.
    const peak = 0.5 * vel;
    amp.gain.setValueCurveAtTime(
      curve(32, (x, i) => (i === 0 || i === 31 ? 0 : peak * Math.min(1, x / 0.08) * Math.min(1, (1 - x) / 0.22))),
      t,
      dur,
    );
    const end = t + dur + 0.05;
    osc.start(t).stop(end);
    vib.start(t).stop(end);
    tremLfo.start(t).stop(end);
    pool.track([osc, vib, trem, tremLfo, f1, f2, f2g, f3, f3g, amp, pan, far], dur + 0.4);
  };
  return {
    trigger(t, night) {
      if (pool.size >= MAX_SHOTS) return;
      // lambs (higher) are a little more likely than ewes: cuter
      const f0 = Math.random() < 0.6 ? rand(240, 300) : rand(180, 240);
      const dur = rand(0.6, 1.1);
      const side = rand(-0.7, 0.7);
      const vel = night ? 0.7 : 1;
      bleat(t, f0, dur, side, vel);
      if (Math.random() < 0.45) {
        const f1 = Math.min(320, Math.max(170, f0 * pick([0.78, 1.2, 1.32])));
        const answerSide = Math.max(-0.85, Math.min(0.85, -side + rand(-0.25, 0.25)));
        bleat(t + dur + rand(0.3, 0.9), f1, rand(0.6, 1.0), answerSide, vel * rand(0.65, 0.85));
      }
    },
    dispose: () => pool.dispose(),
  };
};

/** Distant cowbell: two detuned square partials through a body bandpass, dull and mostly reverb, 2–4 clonks. */
const cowbellShot: ShotFactory = (Tone, outs) => {
  const pan = new Tone.Panner(0).connect(outs.dry);
  const far = new Tone.Gain(1).connect(outs.far);
  pan.connect(far);
  const lp = new Tone.Filter({ type: 'lowpass', frequency: 2400 }).connect(pan);
  const body = new Tone.Filter({ type: 'bandpass', frequency: 900, Q: 1.5 }).connect(lp);
  const env = { attack: 0.002, decay: 0.45, sustain: 0, release: 0.3 };
  const a = new Tone.Synth({ oscillator: { type: 'square' }, envelope: env, volume: -34 }).connect(body);
  const b = new Tone.Synth({ oscillator: { type: 'square' }, envelope: env, volume: -37 }).connect(body);
  return {
    trigger(t) {
      pan.pan.setValueAtTime(pick([-1, 1]) * rand(0.55, 0.9), t);
      const n = 2 + Math.floor(Math.random() * 3);
      let s = t;
      const k = rand(0.97, 1.03);
      for (let i = 0; i < n; i++) {
        const v = rand(0.4, 0.9);
        a.triggerAttackRelease(562 * k, 0.05, s, v);
        b.triggerAttackRelease(843 * k, 0.05, s, v);
        s += rand(0.35, 0.8);
      }
    },
    dispose() {
      a.dispose();
      b.dispose();
      body.dispose();
      lp.dispose();
      pan.dispose();
      far.dispose();
    },
  };
};

type MeadowShot = 'bleat' | 'song' | 'cowbell' | 'owl';

export const MEADOW_SPEC: SceneSpec<MeadowShot> = {
  source: FLOCK_CURVE,
  nightLayer: cricketsLayer,
  shots: { bleat: bleatShot, song: birdShot('song'), cowbell: cowbellShot, owl: owlShot },
  weights: {
    day: { bleat: 0.5, song: 0.35, cowbell: 0.15, owl: 0 },
    night: { bleat: 0.35, song: 0, cowbell: 0, owl: 0.65 },
  },
  build(Tone, bag, out, night) {
    let isNight = night;
    // Breeze in the grass: high, airy band, about −30 dBFS.
    const breeze = windBed(
      Tone,
      bag,
      out,
      {
        noise: 'pink',
        lo: 1600,
        hi: 4800,
        q: 0.6,
        rate: 0.09,
        gustRate: 0.13,
        gustMin: 0.25,
        width: 0.8,
        gain: 0.5,
        dayCutoff: 9000,
        nightCutoff: 3200,
        nightRate: 0.6,
      },
      night,
    );

    // Faint insect hum (day only): two beating sawtooths with a wobble, passing by now and then.
    const humA = bag.src(new Tone.Oscillator({ type: 'sawtooth', frequency: 221 }));
    const humB = bag.src(new Tone.Oscillator({ type: 'sawtooth', frequency: 229, volume: -4 }));
    const humWobble = bag.src(new Tone.LFO({ frequency: 5.3, min: -25, max: 25 }));
    const humBand = bag.add(new Tone.Filter({ type: 'bandpass', frequency: 480, Q: 1.2 }));
    const humSwell = bag.add(new Tone.Gain(0));
    const humSwellLfo = bag.src(new Tone.LFO({ frequency: 0.05, min: 0.1, max: 1, phase: 180 }));
    const humLevel = bag.add(new Tone.Gain(night ? 0 : INSECT_GAIN));
    const humPan = bag.add(new Tone.Panner(0));
    const humDrift = bag.src(new Tone.LFO({ frequency: 0.037, min: -0.6, max: 0.6 }));
    humWobble.connect(humA.detune);
    humSwellLfo.connect(humSwell.gain);
    humDrift.connect(humPan.pan);
    humA.connect(humBand);
    humB.connect(humBand);
    humBand.chain(humSwell, humLevel, humPan, out);

    // The flock munching: crunchy bandpassed white noise gated by unrelated chewing rhythms (two sheep), plus
    // slow swells of grass being torn (pink noise, lower band).
    const src = sourceChain(Tone, bag, out, FLOCK_MAX_GAIN, { nightGain: 0.5, nightCutoff: 0.7, isNight: () => isNight });
    const chewers = [
      { band: 2600, a: 3.1, b: 4.7 },
      { band: 3300, a: 2.6, b: 3.9 },
    ];
    for (const c of chewers) {
      const noise = bag.src(new Tone.Noise({ type: 'white' }));
      const band = bag.add(new Tone.Filter({ type: 'bandpass', frequency: c.band, Q: 1.2 }));
      const chew = bag.add(new Tone.Gain(0));
      const lfoA = bag.src(new Tone.LFO({ frequency: c.a, type: 'square', min: 0, max: 0.6 }));
      const lfoB = bag.src(new Tone.LFO({ frequency: c.b, min: 0, max: 0.4, phase: 120 }));
      lfoA.connect(chew.gain);
      lfoB.connect(chew.gain);
      noise.chain(band, chew, src.input);
    }
    const tear = bag.src(new Tone.Noise({ type: 'pink' }));
    const tearBand = bag.add(new Tone.Filter({ type: 'bandpass', frequency: 900, Q: 0.8 }));
    const tearGain = bag.add(new Tone.Gain(0));
    const tearLfo = bag.src(new Tone.LFO({ frequency: 0.37, min: 0, max: 0.5 }));
    tearLfo.connect(tearGain.gain);
    tear.chain(tearBand, tearGain, src.input);

    return {
      setNight(n, seconds) {
        isNight = n;
        breeze.setNight(n, seconds);
        humLevel.gain.rampTo(n ? 0 : INSECT_GAIN, seconds);
      },
      setSource: (t, seconds) => src.apply(t, seconds),
    };
  },
};

export const createMeadowScene: SceneFactory = (Tone, outs, { night }) => createSceneVoice(Tone, outs, MEADOW_SPEC, night);
