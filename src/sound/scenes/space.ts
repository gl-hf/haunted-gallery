/**
 * OPEN SPACE: deep cosmic hum (detuned low sine pairs beating slowly + filtered brown noise), the planet as a
 * positional shimmering FM drone, one-shots: radio static with "tuning", distant sonar pings, a pulsar tick run.
 * Night: darker filters and slower breathing; same one-shots.
 */
import { curve, hann, MAX_SHOTS, rand, ShotPool } from '../patches/common';
import { createSceneVoice, sourceChain, type SceneFactory, type SceneSpec, type ShotFactory } from './kit';
import type { SourceCurve } from './policy';

export const PLANET_CURVE: SourceCurve = { baseCutoff: 400, spanCutoff: 4000, minGain: 0.15 };
/** Planet drone at proximity 1: about −22 dBFS. */
export const PLANET_MAX_GAIN = 0.15;

/**
 * Radio static burst (1.2–2.4 s): bandpassed white noise, amplitude-modulated by an LFO whose rate sweeps
 * (the "tuning" warble), random crackle spikes on a high band, and a faint heterodyne whistle gliding across.
 */
const staticShot: ShotFactory = (Tone, outs) => {
  const pool = new ShotPool();
  return {
    trigger(t, night) {
      if (pool.size >= MAX_SHOTS) return;
      const dur = rand(1.2, 2.4);
      const noise = new Tone.Noise({ type: 'white' });
      const band = new Tone.Filter({ type: 'bandpass', frequency: night ? 1300 : 1800, Q: 1.2 });
      const am = new Tone.Gain(0);
      const tune = new Tone.LFO({ frequency: 8, min: 0.1, max: 1 });
      const crackleHp = new Tone.Filter({ type: 'highpass', frequency: 3000 });
      const crackle = new Tone.Gain(0);
      const whistle = new Tone.Oscillator({ type: 'sine', frequency: 2400 });
      const whistleGain = new Tone.Gain(0);
      const amp = new Tone.Gain(0);
      const lp = new Tone.Filter({ type: 'lowpass', frequency: 5000 });
      const pan = new Tone.Panner(rand(-0.5, 0.5));
      const far = new Tone.Gain(0.3).connect(outs.far);
      tune.connect(am.gain);
      noise.connect(band);
      band.chain(am, amp);
      noise.chain(crackleHp, crackle, amp);
      whistle.chain(whistleGain, amp);
      amp.chain(lp, pan, outs.dry);
      pan.connect(far);

      tune.frequency.setValueCurveAtTime(curve(12, (x) => 6 + 130 * hann(x * 0.8) + 20 * x), t, dur);
      crackle.gain.setValueCurveAtTime(
        curve(96, (_x, i) => (i === 0 || i === 95 ? 0 : Math.random() < 0.14 ? rand(0.3, 1) : 0)),
        t,
        dur,
      );
      whistle.frequency.setValueCurveAtTime(curve(12, (x) => 2400 - 1500 * Math.sin(Math.PI * x) + 300 * x), t, dur);
      whistleGain.gain.setValueCurveAtTime(curve(12, (x) => 0.04 * hann(x)), t, dur);
      amp.gain.setValueCurveAtTime(
        curve(32, (x, i) => (i === 0 || i === 31 ? 0 : 0.25 * hann(x) ** 0.5 * rand(0.8, 1))),
        t,
        dur,
      );
      const end = t + dur + 0.05;
      noise.start(t).stop(end);
      tune.start(t).stop(end);
      whistle.start(t).stop(end);
      pool.track([noise, band, am, tune, crackleHp, crackle, whistle, whistleGain, amp, lp, pan, far], dur + 0.3);
    },
    dispose: () => pool.dispose(),
  };
};

/** Distant sonar ping: a soft sine with a long decay, mostly reverb, sometimes a fainter echo a little lower. */
const sonarShot: ShotFactory = (Tone, outs) => {
  const pan = new Tone.Panner(0).connect(outs.dry);
  const far = new Tone.Gain(1.2).connect(outs.far);
  pan.connect(far);
  const synth = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.006, decay: 1.6, sustain: 0, release: 1.2 },
    volume: -30,
  }).connect(pan);
  return {
    trigger(t, night) {
      pan.pan.setValueAtTime(rand(-0.6, 0.6), t);
      const f = rand(1050, 1250) * (night ? 0.8 : 1);
      synth.triggerAttackRelease(f, 0.05, t, 0.8);
      if (Math.random() < 0.6) synth.triggerAttackRelease(f * 0.985, 0.05, t + rand(0.8, 1.2), 0.35);
    },
    dispose() {
      synth.dispose();
      pan.dispose();
      far.dispose();
    },
  };
};

/** Pulsar: a steady run of short ticks (main pulse + faint interpulse), fading in and out, drifting in pan. */
const pulsarShot: ShotFactory = (Tone, outs) => {
  const pan = new Tone.Panner(0).connect(outs.dry);
  const far = new Tone.Gain(0.4).connect(outs.far);
  pan.connect(far);
  const hp = new Tone.Filter({ type: 'highpass', frequency: 600 }).connect(pan);
  const synth = new Tone.Synth({
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.001, decay: 0.025, sustain: 0, release: 0.02 },
    volume: -28,
  }).connect(hp);
  return {
    trigger(t) {
      const n = 10 + Math.floor(Math.random() * 9);
      const period = rand(0.18, 0.6);
      const f = rand(1500, 2100);
      const from = rand(-0.5, 0.5);
      pan.pan.setValueAtTime(from, t);
      pan.pan.linearRampToValueAtTime(-from * 0.6, t + n * period);
      for (let i = 0; i < n; i++) {
        const v = 0.15 + 0.6 * hann((i + 0.5) / n);
        const s = t + i * period;
        synth.triggerAttackRelease(f, 0.02, s, v);
        synth.triggerAttackRelease(f * 0.94, 0.02, s + period * 0.4, v * 0.35);
      }
    },
    dispose() {
      synth.dispose();
      hp.dispose();
      pan.dispose();
      far.dispose();
    },
  };
};

type SpaceShot = 'static' | 'sonar' | 'pulsar';
const SPACE_WEIGHTS = { static: 0.35, sonar: 0.35, pulsar: 0.3 } as const;

export const SPACE_SPEC: SceneSpec<SpaceShot> = {
  source: PLANET_CURVE,
  shots: { static: staticShot, sonar: sonarShot, pulsar: pulsarShot },
  weights: { day: SPACE_WEIGHTS, night: SPACE_WEIGHTS },
  build(Tone, bag, out, night) {
    let isNight = night;
    // Cosmic hum, about −30 dBFS: 40 / 60 Hz sine pairs detuned by a fraction of a hertz (slow beating), plus
    // quiet 120 Hz partials so laptop speakers carry something of it, plus breathing low brown noise.
    const humTone = bag.add(new Tone.Filter({ type: 'lowpass', frequency: night ? 220 : 400, rolloff: -12 }));
    humTone.connect(out);
    const partials: ReadonlyArray<readonly [hz: number, gain: number]> = [
      [40, 0.02],
      [40.3, 0.02],
      [60, 0.016],
      [60.45, 0.016],
      [120, 0.01],
      [120.7, 0.01],
    ];
    for (const [hz, gain] of partials) {
      const osc = bag.src(new Tone.Oscillator({ type: 'sine', frequency: hz }));
      const g = bag.add(new Tone.Gain(gain));
      osc.chain(g, humTone);
    }
    const brown = bag.src(new Tone.Noise({ type: 'brown' }));
    const brownLp = bag.add(new Tone.Filter({ type: 'lowpass', frequency: 260, rolloff: -24 }));
    const breatheBase = 0.03;
    const breathe = bag.src(new Tone.LFO({ frequency: breatheBase * (night ? 0.6 : 1), min: 140, max: 420 }));
    const brownGain = bag.add(new Tone.Gain(0.12));
    breathe.connect(brownLp.frequency);
    brown.chain(brownLp, brownGain, humTone);

    // Planet: two FM voices a slightly sharp fifth apart, modulation index drifting slowly (the shimmer),
    // a pair of high partials with slow tremolo, all under one slow swell.
    const src = sourceChain(Tone, bag, out, PLANET_MAX_GAIN, { nightCutoff: 0.6, isNight: () => isNight });
    const swell = bag.add(new Tone.Gain(0.8));
    const swellLfo = bag.src(new Tone.LFO({ frequency: 0.13, min: 0.6, max: 1 }));
    swellLfo.connect(swell.gain);
    swell.connect(src.input);
    const fm = (hz: number, harmonicity: number, idx: [number, number], idxRate: number, gain: number) => {
      const osc = bag.src(
        new Tone.FMOscillator({ frequency: hz, type: 'sine', modulationType: 'sine', harmonicity, modulationIndex: idx[0] }),
      );
      const lfo = bag.src(new Tone.LFO({ frequency: idxRate, min: idx[0], max: idx[1] }));
      const g = bag.add(new Tone.Gain(gain));
      lfo.connect(osc.modulationIndex);
      osc.chain(g, swell);
      return osc;
    };
    fm(110, 2, [0.5, 3.5], 0.06, 0.5);
    fm(165.4, 1.5, [0.3, 2.5], 0.041, 0.35);
    for (const [hz, rate] of [
      [660, 0.2],
      [990.6, 0.27],
    ] as const) {
      const osc = bag.src(new Tone.Oscillator({ type: 'sine', frequency: hz }));
      const trem = bag.add(new Tone.Gain(0));
      const tremLfo = bag.src(new Tone.LFO({ frequency: rate, min: 0, max: 0.12 }));
      tremLfo.connect(trem.gain);
      osc.chain(trem, swell);
    }

    return {
      setNight(n, seconds) {
        isNight = n;
        humTone.frequency.rampTo(n ? 220 : 400, seconds);
        breathe.frequency.rampTo(breatheBase * (n ? 0.6 : 1), seconds);
      },
      setSource: (t, seconds) => src.apply(t, seconds),
    };
  },
};

export const createSpaceScene: SceneFactory = (Tone, outs, { night }) => createSceneVoice(Tone, outs, SPACE_SPEC, night);
