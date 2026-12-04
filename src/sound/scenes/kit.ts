/**
 * Building blocks for the scene soundscapes (mountains / meadow / space). Type-only imports from 'tone': the
 * module is passed in by the engine after opt-in (tests inject a fake).
 *
 * A scene voice = bed (continuous, day/night aware) + optional positional source + lazily built one-shots,
 * all into a per-scene `mix` gain (→ scene bus, dry + shared reverb send) and a `farMix` gain (→ reverb only,
 * for distant one-shots). Crossfades ramp both gains.
 *
 * All synthesis is our own (Tone.js oscillators, noise and filters); no samples, no third-party audio.
 */
import type * as ToneNS from 'tone';
import type { AudioSourceHint } from '@/backdrop/contracts';
import {
  createLayer,
  curve,
  hann,
  MAX_SHOTS,
  rand,
  ShotPool,
  simpleGraph,
  type AudioOut,
  type LayerFactory,
  type LayerVoice,
  type ToneModule,
} from '../patches/common';
import {
  chooseOneShot,
  SOURCE_EPSILON,
  SOURCE_RAMP_S,
  sourceTargets,
  type OneShotWeights,
  type SourceCurve,
  type SourceTargets,
} from './policy';

export interface SceneOuts {
  /** scene bus input (dry, plus the bus-level reverb send) */
  dry: AudioOut;
  /** shared reverb input only (distance) */
  far: AudioOut;
}

export interface SceneVoice {
  /** Scene level 0..1 (crossfades). */
  setLevel(level: number, seconds: number): void;
  setNight(night: boolean, seconds: number): void;
  /** Cheap: a few param ramps, never creates nodes. Small changes are skipped. */
  setSource(hint: AudioSourceHint | null): void;
  /** Fire one random one-shot now (choice from `r` in [0, 1)); returns its id. */
  oneShot(r: number): string | null;
  readonly night: boolean;
  /** Last source targets applied (dev overlay). */
  readonly source: SourceTargets | null;
  dispose(): void;
}

export type SceneFactory = (Tone: ToneModule, outs: SceneOuts, opts: { night: boolean }) => SceneVoice;

export interface ShotVoice {
  trigger(time: number, night: boolean): void;
  dispose(): void;
}
export type ShotFactory = (Tone: ToneModule, outs: SceneOuts) => ShotVoice;

interface Disposable {
  dispose(): unknown;
}
interface Startable {
  start(time?: number): unknown;
  stop(time?: number): unknown;
}

/** Collects nodes of a long-lived graph: starts sources once, stops + disposes everything at the end. */
export class Bag {
  private readonly nodes: Disposable[] = [];
  private readonly sources: Startable[] = [];

  add<T extends Disposable>(node: T): T {
    this.nodes.push(node);
    return node;
  }

  /** A source (Noise, Oscillator, LFO): started by `start`, stopped by `dispose`. */
  src<T extends Disposable & Startable>(node: T): T {
    this.sources.push(node);
    return this.add(node);
  }

  start(time: number): void {
    for (const s of this.sources) s.start(time);
  }

  dispose(time: number): void {
    for (const s of this.sources) s.stop(time);
    for (const n of this.nodes) n.dispose();
    this.nodes.length = 0;
    this.sources.length = 0;
  }
}

/** What a scene's `build` returns: the continuous part. */
export interface SceneGraph {
  setNight(night: boolean, seconds: number): void;
  /** Apply positional source targets (only called when the scene has a `source` curve). */
  setSource?(targets: SourceTargets, seconds: number): void;
}

export interface SceneSpec<K extends string> {
  /** Build bed + source into `bag`, output into `out`. `night` = initial state. */
  build(Tone: ToneModule, bag: Bag, out: AudioOut, night: boolean): SceneGraph;
  /** Positional source mapping, or null if the scene has none. */
  source: SourceCurve | null;
  /** Night-only continuous layer (crickets), built on first night. */
  nightLayer?: LayerFactory;
  shots: Record<K, ShotFactory>;
  weights: { day: OneShotWeights<K>; night: OneShotWeights<K> };
}

const LEVEL_MIN_RAMP_S = 0.05;

export function createSceneVoice<K extends string>(
  Tone: ToneModule,
  outs: SceneOuts,
  spec: SceneSpec<K>,
  initialNight: boolean,
): SceneVoice {
  const mix = new Tone.Gain(0).connect(outs.dry);
  const farMix = new Tone.Gain(0).connect(outs.far);
  const shotOuts: SceneOuts = { dry: mix, far: farMix };
  const bag = new Bag();
  let night = initialNight;
  const graph = spec.build(Tone, bag, mix, night);
  bag.start(Tone.now());
  const nightLayer: LayerVoice | null = spec.nightLayer ? spec.nightLayer(Tone, mix) : null;
  if (night) nightLayer?.setLevel(1, 0.05);
  const shots = new Map<K, ShotVoice>();
  // Preallocated: setSource runs ~10×/s and must not allocate.
  const scratch: SourceTargets = { pan: 0, proximity: 0, gain: 0, cutoff: 0, offCutoff: 0 };
  const current: SourceTargets = { pan: 0, proximity: 0, gain: 0, cutoff: 0, offCutoff: 0 };
  let applied: SourceTargets | null = null;
  let disposed = false;

  const applySource = (targets: SourceTargets) => {
    Object.assign(current, targets);
    applied = current;
    graph.setSource?.(current, SOURCE_RAMP_S);
  };
  if (spec.source) applySource(sourceTargets(null, spec.source, scratch));

  return {
    get night() {
      return night;
    },
    get source() {
      return applied;
    },
    setLevel(level, seconds) {
      if (disposed) return;
      const v = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
      const s = Math.max(LEVEL_MIN_RAMP_S, seconds);
      mix.gain.rampTo(v, s);
      farMix.gain.rampTo(v, s);
    },
    setNight(next, seconds) {
      if (disposed || next === night) return;
      night = next;
      graph.setNight(night, seconds);
      nightLayer?.setLevel(night ? 1 : 0, seconds);
      if (applied && spec.source) {
        // re-apply with the night factor (sources read `night` through their closure)
        graph.setSource?.(applied, seconds);
      }
    },
    setSource(hint) {
      if (disposed || !spec.source) return;
      const t = sourceTargets(hint, spec.source, scratch);
      if (
        applied &&
        Math.abs(t.pan - applied.pan) < SOURCE_EPSILON &&
        Math.abs(t.proximity - applied.proximity) < SOURCE_EPSILON &&
        Math.abs(t.offCutoff - applied.offCutoff) < 1
      ) {
        return;
      }
      applySource(t);
    },
    oneShot(r) {
      if (disposed) return null;
      const id = chooseOneShot(night ? spec.weights.night : spec.weights.day, r);
      if (id === null) return null;
      let voice = shots.get(id);
      if (!voice) {
        voice = spec.shots[id](Tone, shotOuts);
        shots.set(id, voice);
      }
      voice.trigger(Tone.now() + 0.05, night);
      return id;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const v of shots.values()) v.dispose();
      shots.clear();
      nightLayer?.dispose();
      bag.dispose(Tone.now());
      mix.dispose();
      farMix.dispose();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Beds

export interface WindBedOptions {
  noise: 'pink' | 'white';
  /** bandpass sweep range (Hz) */
  lo: number;
  hi: number;
  q: number;
  /** sweep LFO rate (Hz) */
  rate: number;
  /** gust LFO rate (Hz), minimum gust gain */
  gustRate: number;
  gustMin: number;
  /** stereo width: the two uncorrelated noise channels sit at ±width */
  width: number;
  /** output gain */
  gain: number;
  /** final low-pass, day / night (Hz) */
  dayCutoff: number;
  nightCutoff: number;
  /** gust and sweep LFO rates are multiplied by this at night (slower gusts) */
  nightRate: number;
}

/**
 * Stereo wind: two uncorrelated noise channels, each with its own bandpass sweep and gust LFO at unrelated
 * rates and phases (wide, irregular), into a shared low-pass that darkens at night.
 */
export function windBed(Tone: ToneModule, bag: Bag, out: AudioOut, o: WindBedOptions, night: boolean): SceneGraph {
  const tone = bag.add(new Tone.Filter({ type: 'lowpass', frequency: night ? o.nightCutoff : o.dayCutoff, rolloff: -12 }));
  const level = bag.add(new Tone.Gain(o.gain));
  tone.chain(level, out);
  const lfos: Array<{ lfo: ToneNS.LFO; base: number }> = [];
  [-1, 1].forEach((side, i) => {
    const rateK = i === 0 ? 1 : 1.27;
    const gustK = i === 0 ? 1 : 0.83;
    const noise = bag.src(new Tone.Noise({ type: o.noise }));
    const band = bag.add(new Tone.Filter({ type: 'bandpass', frequency: (o.lo + o.hi) / 2, Q: o.q }));
    const sweepRate = o.rate * rateK;
    const sweep = bag.src(new Tone.LFO({ frequency: sweepRate * (night ? o.nightRate : 1), min: o.lo, max: o.hi, phase: i * 140 }));
    const gust = bag.add(new Tone.Gain(o.gustMin));
    const gustRate = o.gustRate * gustK;
    const gustLfo = bag.src(
      new Tone.LFO({ frequency: gustRate * (night ? o.nightRate : 1), min: o.gustMin, max: 1, phase: i * 200 }),
    );
    const pan = bag.add(new Tone.Panner(side * o.width));
    sweep.connect(band.frequency);
    gustLfo.connect(gust.gain);
    noise.chain(band, gust, pan, tone);
    lfos.push({ lfo: sweep, base: sweepRate }, { lfo: gustLfo, base: gustRate });
  });
  return {
    setNight(n, seconds) {
      tone.frequency.rampTo(n ? o.nightCutoff : o.dayCutoff, seconds);
      for (const { lfo, base } of lfos) lfo.frequency.rampTo(base * (n ? o.nightRate : 1), seconds);
    },
  };
}

/**
 * Positional source shell: `input` → low-pass (proximity) → off-screen low-pass → gain (proximity) → panner → out.
 * `nightGain` scales the gain at night (sheep are quieter at night, etc.).
 */
export function sourceChain(
  Tone: ToneModule,
  bag: Bag,
  out: AudioOut,
  maxGain: number,
  opts: { nightGain?: number; nightCutoff?: number; isNight: () => boolean },
) {
  const input = bag.add(new Tone.Gain(1));
  const lp = bag.add(new Tone.Filter({ type: 'lowpass', frequency: 600, rolloff: -24, Q: 0.4 }));
  const off = bag.add(new Tone.Filter({ type: 'lowpass', frequency: 16000, rolloff: -12 }));
  const gain = bag.add(new Tone.Gain(0));
  const panner = bag.add(new Tone.Panner(0));
  input.chain(lp, off, gain, panner, out);
  return {
    input,
    apply(t: SourceTargets, seconds: number) {
      const n = opts.isNight();
      lp.frequency.rampTo(t.cutoff * (n ? (opts.nightCutoff ?? 0.6) : 1), seconds);
      off.frequency.rampTo(t.offCutoff, seconds);
      gain.gain.rampTo(t.gain * maxGain * (n ? (opts.nightGain ?? 1) : 1), seconds);
      panner.pan.rampTo(t.pan, seconds);
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Night layer: crickets

/** Two crickets (pulsed sines ~4.6 / 5.2 kHz, chirp groups at unrelated rates), left and right, faint. */
export const cricketsLayer: LayerFactory = (Tone, out) =>
  createLayer(Tone, out, 1, () => {
    const output = new Tone.Gain(1);
    const sources: Startable[] = [];
    const nodes: Disposable[] = [output];
    const crickets = [
      { hz: 4650, pulse: 30, chirp: 2.6, pan: -0.55, gain: 0.03 },
      { hz: 5230, pulse: 34, chirp: 1.9, pan: 0.6, gain: 0.022 },
    ];
    for (const c of crickets) {
      const osc = new Tone.Oscillator({ type: 'sine', frequency: c.hz });
      const pulse = new Tone.Gain(0);
      const pulseLfo = new Tone.LFO({ frequency: c.pulse, type: 'square', min: 0, max: 1 });
      const chirp = new Tone.Gain(0);
      const chirpLfo = new Tone.LFO({ frequency: c.chirp, type: 'square', min: 0, max: 1, phase: c.pan > 0 ? 90 : 0 });
      // softens the square gating so it reads as a buzz, not clicks
      const band = new Tone.Filter({ type: 'bandpass', frequency: c.hz, Q: 4 });
      const level = new Tone.Gain(c.gain);
      const pan = new Tone.Panner(c.pan);
      pulseLfo.connect(pulse.gain);
      chirpLfo.connect(chirp.gain);
      osc.chain(pulse, chirp, band, level, pan, output);
      sources.push(osc, pulseLfo, chirpLfo);
      nodes.push(osc, pulse, pulseLfo, chirp, chirpLfo, band, level, pan);
    }
    return simpleGraph(output, sources, nodes);
  });

// ---------------------------------------------------------------------------------------------
// Shared one-shots

/** Sends a shot's output to the scene mix and (scaled) to the reverb. Returns the node to connect into. */
function shotBus(Tone: ToneModule, outs: SceneOuts, farAmount: number) {
  const pan = new Tone.Panner(0).connect(outs.dry);
  const far = new Tone.Gain(farAmount).connect(outs.far);
  pan.connect(far);
  return { pan, far, dispose: () => (pan.dispose(), far.dispose()) };
}

/** Great-horned-owl style hoot pattern "hoo h'HOOO hoo hoo", ~330 Hz sine, distant. */
export const owlShot: ShotFactory = (Tone, outs) => {
  const bus = shotBus(Tone, outs, 0.9);
  const lp = new Tone.Filter({ type: 'lowpass', frequency: 1000 }).connect(bus.pan);
  const synth = new Tone.Synth({
    oscillator: { type: 'sine' },
    envelope: { attack: 0.06, decay: 0.1, sustain: 0.85, release: 0.2 },
    volume: -26,
  }).connect(lp);
  const pattern: ReadonlyArray<readonly [start: number, dur: number, vel: number, bend: number]> = [
    [0, 0.16, 0.8, 1],
    [0.42, 0.11, 0.65, 0.98],
    [0.62, 0.55, 0.85, 1.04],
    [1.45, 0.15, 0.6, 1],
    [1.74, 0.3, 0.62, 0.99],
  ];
  return {
    trigger(t) {
      bus.pan.pan.setValueAtTime(rand(-0.7, 0.7), t);
      const f = rand(300, 370);
      for (const [start, dur, vel, bend] of pattern) {
        synth.triggerAttackRelease(f * bend, dur, t + start, vel);
        synth.frequency.linearRampToValueAtTime(f * bend * 0.93, t + start + dur);
      }
    },
    dispose() {
      synth.dispose();
      lp.dispose();
      bus.dispose();
    },
  };
};

/**
 * Small birds. `chirps`: 3–7 fast upward/downward chirps (mountain finches); `song`: a warbled phrase with a trill
 * (meadow songbird). An FM voice with a slow modulator gives the throaty warble without harsh sidebands.
 */
export function birdShot(style: 'chirps' | 'song'): ShotFactory {
  return (Tone, outs) => {
    const bus = shotBus(Tone, outs, 0.5);
    const hp = new Tone.Filter({ type: 'highpass', frequency: 1400 }).connect(bus.pan);
    const synth = new Tone.FMSynth({
      harmonicity: 0.012,
      modulationIndex: 4,
      oscillator: { type: 'sine' },
      modulation: { type: 'sine' },
      envelope: { attack: 0.006, decay: 0.04, sustain: 0.7, release: 0.03 },
      modulationEnvelope: { attack: 0.002, decay: 0.05, sustain: 0.5, release: 0.03 },
      volume: style === 'chirps' ? -32 : -30,
    }).connect(hp);
    const note = (start: number, f0: number, f1: number, dur: number, vel: number) => {
      synth.triggerAttackRelease(f0, dur, start, vel);
      synth.frequency.exponentialRampToValueAtTime(f1, start + dur);
    };
    return {
      trigger(t) {
        bus.pan.pan.setValueAtTime(rand(-0.8, 0.8), t);
        let s = t;
        if (style === 'chirps') {
          const n = 3 + Math.floor(Math.random() * 5);
          const base = rand(3300, 4600);
          for (let i = 0; i < n; i++) {
            const dur = rand(0.035, 0.065);
            const f0 = base * rand(0.92, 1.08);
            note(s, f0, f0 * (Math.random() < 0.6 ? rand(1.25, 1.5) : rand(0.62, 0.75)), dur, rand(0.45, 0.8));
            s += dur + rand(0.05, 0.12);
          }
        } else {
          const base = rand(2400, 3200);
          const n = 4 + Math.floor(Math.random() * 4);
          for (let i = 0; i < n; i++) {
            const dur = rand(0.07, 0.16);
            const f0 = base * rand(0.85, 1.35);
            note(s, f0, f0 * rand(0.8, 1.2), dur, rand(0.4, 0.75));
            s += dur + rand(0.02, 0.07);
          }
          // trill: fast alternation of two close notes
          const a = base * rand(1.2, 1.45);
          const trill = 5 + Math.floor(Math.random() * 6);
          for (let i = 0; i < trill; i++) {
            note(s, i % 2 ? a * 1.12 : a, i % 2 ? a * 1.08 : a * 1.03, 0.035, 0.5 - i * 0.025);
            s += 0.05;
          }
        }
      },
      dispose() {
        synth.dispose();
        hp.dispose();
        bus.dispose();
      },
    };
  };
}

export interface GustOptions {
  /** bandpass sweep low → peak → low (Hz) */
  lo: number;
  peak: number;
  /** peak gain */
  gain: number;
}

/** A strong gust: pink noise through a sweeping bandpass, swelling and passing from one side to the other. */
export function gustShot(o: GustOptions): ShotFactory {
  return (Tone, outs) => {
    const pool = new ShotPool();
    return {
      trigger(t, night) {
        if (pool.size >= MAX_SHOTS) return;
        const dur = rand(3, 4.5) * (night ? 1.4 : 1);
        const dark = night ? 0.6 : 1;
        const noise = new Tone.Noise({ type: 'pink' });
        const band = new Tone.Filter({ type: 'bandpass', frequency: o.lo * dark, Q: 0.9 });
        const amp = new Tone.Gain(0);
        const side = Math.random() < 0.5 ? -1 : 1;
        const pan = new Tone.Panner(side * 0.7);
        const far = new Tone.Gain(0.35).connect(outs.far);
        noise.chain(band, amp, pan, outs.dry);
        pan.connect(far);
        band.frequency.setValueCurveAtTime(
          curve(16, (x) => (o.lo + (o.peak - o.lo) * hann(x) * rand(0.9, 1)) * dark),
          t,
          dur,
        );
        amp.gain.setValueCurveAtTime(
          curve(24, (x, i) => (i === 0 || i === 23 ? 0 : hann(x) ** 0.7 * o.gain * rand(0.85, 1))),
          t,
          dur,
        );
        pan.pan.setValueAtTime(side * 0.7, t);
        pan.pan.linearRampToValueAtTime(-side * 0.6, t + dur);
        noise.start(t).stop(t + dur + 0.05);
        pool.track([noise, band, amp, pan, far], dur + 0.3);
      },
      dispose: () => pool.dispose(),
    };
  };
}
