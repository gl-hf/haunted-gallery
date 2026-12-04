/**
 * MOUNTAINS: high-altitude wind (wide stereo, slow gusts, a faint whistle), the waterfall as positional source,
 * one-shots: distant eagle cry, small birds, a strong gust. Night: darker, slower wind, crickets, owl.
 */
import { curve, MAX_SHOTS, rand, ShotPool } from '../patches/common';
import {
  birdShot,
  createSceneVoice,
  cricketsLayer,
  gustShot,
  owlShot,
  sourceChain,
  windBed,
  type SceneFactory,
  type SceneSpec,
  type ShotFactory,
} from './kit';
import { WATERFALL_CURVE } from './policy';

/** Waterfall max gain: about −20 dBFS RMS at proximity 1 (estimate from the noise spectra; tune with ?sounddebug=1). */
export const WATERFALL_MAX_GAIN = 0.45;

/**
 * Distant eagle cry "kee-eeer": a sawtooth gliding down from ~2.8 kHz with vibrato and a raspy fast wobble,
 * through a bandpass that follows the pitch, panned randomly, mostly reverb. Sometimes a second, lower call.
 */
const eagleShot: ShotFactory = (Tone, outs) => {
  const pool = new ShotPool();
  const call = (t: number, f0: number, dur: number, side: number, vel: number) => {
    const osc = new Tone.Oscillator({ type: 'sawtooth', frequency: f0 });
    const vib = new Tone.LFO({ frequency: rand(5.5, 7), min: -35, max: 35 });
    const rasp = new Tone.LFO({ frequency: rand(28, 36), min: -18, max: 18 });
    const band = new Tone.Filter({ type: 'bandpass', frequency: f0, Q: 3 });
    const lp = new Tone.Filter({ type: 'lowpass', frequency: 4800 });
    const amp = new Tone.Gain(0);
    const pan = new Tone.Panner(side);
    const far = new Tone.Gain(0.9).connect(outs.far);
    vib.connect(osc.detune);
    rasp.connect(osc.detune);
    osc.chain(band, lp, amp, pan, outs.dry);
    pan.connect(far);
    const pitch = curve(24, (x) => f0 * (x < 0.1 ? 0.92 + 1.3 * x : 1.05 - 0.43 * ((x - 0.1) / 0.9) ** 1.4));
    osc.frequency.setValueCurveAtTime(pitch, t, dur);
    band.frequency.setValueCurveAtTime(pitch, t, dur);
    amp.gain.setValueCurveAtTime(
      curve(32, (x, i) => (i === 0 || i === 31 ? 0 : Math.min(1, x * 9) * (1 - x) ** 0.6 * 0.055 * vel)),
      t,
      dur,
    );
    osc.start(t).stop(t + dur + 0.05);
    vib.start(t).stop(t + dur + 0.05);
    rasp.start(t).stop(t + dur + 0.05);
    pool.track([osc, vib, rasp, band, lp, amp, pan, far], dur + 0.4);
  };
  return {
    trigger(t) {
      if (pool.size >= MAX_SHOTS) return;
      const side = rand(-0.85, 0.85);
      const f0 = rand(2600, 3100);
      const dur = rand(1.0, 1.5);
      call(t, f0, dur, side, 1);
      if (Math.random() < 0.4) call(t + dur + rand(0.5, 1.1), f0 * rand(0.9, 0.97), dur * rand(0.8, 1), side * 0.9, 0.75);
    },
    dispose: () => pool.dispose(),
  };
};

type MountainShot = 'eagle' | 'birds' | 'gust' | 'owl';

export const MOUNTAINS_SPEC: SceneSpec<MountainShot> = {
  source: WATERFALL_CURVE,
  nightLayer: cricketsLayer,
  shots: {
    eagle: eagleShot,
    birds: birdShot('chirps'),
    // 0.5 (was 0.8): bandpassed pink noise at 0.8 peaked near −10 dBFS; one-shots stay under ≈ −14 dBFS.
    gust: gustShot({ lo: 500, peak: 1900, gain: 0.5 }),
    owl: owlShot,
  },
  weights: {
    day: { eagle: 0.3, birds: 0.45, gust: 0.25, owl: 0 },
    night: { eagle: 0, birds: 0, gust: 0.45, owl: 0.55 },
  },
  build(Tone, bag, out, night) {
    let isNight = night;
    // Bed: wide high-altitude wind, about −30 dBFS.
    const wind = windBed(
      Tone,
      bag,
      out,
      {
        noise: 'pink',
        lo: 300,
        hi: 1400,
        q: 0.6,
        rate: 0.05,
        gustRate: 0.07,
        gustMin: 0.2,
        width: 0.75,
        gain: 0.5,
        dayCutoff: 6500,
        nightCutoff: 1800,
        nightRate: 0.6,
      },
      night,
    );

    // Faint whistle of wind over the ridge: narrow band of white noise, slowly drifting, swelling now and then.
    const whistleNoise = bag.src(new Tone.Noise({ type: 'white' }));
    const whistleBand = bag.add(new Tone.Filter({ type: 'bandpass', frequency: 1900, Q: 9 }));
    const whistleSweep = bag.src(new Tone.LFO({ frequency: 0.031, min: 1400, max: 2600 }));
    const whistleGain = bag.add(new Tone.Gain(0));
    const whistleSwell = bag.src(new Tone.LFO({ frequency: 0.045, min: 0, max: 0.18, phase: 270 }));
    const whistleTone = bag.add(new Tone.Filter({ type: 'lowpass', frequency: night ? 1500 : 6000 }));
    const whistlePan = bag.add(new Tone.Panner(0));
    const whistleDrift = bag.src(new Tone.LFO({ frequency: 0.023, min: -0.6, max: 0.6 }));
    whistleSweep.connect(whistleBand.frequency);
    whistleSwell.connect(whistleGain.gain);
    whistleDrift.connect(whistlePan.pan);
    whistleNoise.chain(whistleBand, whistleGain, whistleTone, whistlePan, out);

    // Waterfall: white + pink noise (the hiss and body) and a low rumble band, through the positional chain.
    const src = sourceChain(Tone, bag, out, WATERFALL_MAX_GAIN, {
      nightGain: 0.9,
      nightCutoff: 0.75,
      isNight: () => isNight,
    });
    const white = bag.src(new Tone.Noise({ type: 'white' }));
    const whiteGain = bag.add(new Tone.Gain(0.25));
    const pink = bag.src(new Tone.Noise({ type: 'pink' }));
    const pinkGain = bag.add(new Tone.Gain(1));
    const brown = bag.src(new Tone.Noise({ type: 'brown' }));
    const rumbleLp = bag.add(new Tone.Filter({ type: 'lowpass', frequency: 160, rolloff: -24 }));
    const rumbleGain = bag.add(new Tone.Gain(0.5));
    // slow "breathing" of the falling water so it is not a static hiss
    const breath = bag.add(new Tone.Gain(0.9));
    const breathLfo = bag.src(new Tone.LFO({ frequency: 0.17, min: 0.8, max: 1 }));
    breathLfo.connect(breath.gain);
    white.chain(whiteGain, breath);
    pink.chain(pinkGain, breath);
    brown.chain(rumbleLp, rumbleGain, breath);
    breath.connect(src.input);

    return {
      setNight(n, seconds) {
        isNight = n;
        wind.setNight(n, seconds);
        whistleTone.frequency.rampTo(n ? 1500 : 6000, seconds);
      },
      setSource: (t, seconds) => src.apply(t, seconds),
    };
  },
};

export const createMountainsScene: SceneFactory = (Tone, outs, { night }) =>
  createSceneVoice(Tone, outs, MOUNTAINS_SPEC, night);
