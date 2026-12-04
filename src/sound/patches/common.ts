/**
 * Shared patch plumbing. Only *type* imports from 'tone' here: the module itself is passed in
 * by the engine after the user opted in, which keeps Tone (and its AudioContext) out of the
 * site bundle and lets tests inject a fake.
 */
import type * as ToneNS from 'tone';

export type ToneModule = typeof ToneNS;
export type AudioOut = ToneNS.ToneAudioNode;

export interface ShotParams {
  /** 0..1 */
  intensity: number;
  /** pitch multiplier */
  rate: number;
  /** -1..1, or null when the caller did not ask for a position */
  pan: number | null;
}

/** Live per-shot instances allowed per effect (requirement: cap concurrent voices). */
export const MAX_SHOTS = 3;

/** A one-shot effect. Created once on first use and reused; `dispose` frees every node it owns. */
export interface SfxVoice {
  trigger(time: number, params: ShotParams): void;
  dispose(): void;
}
export type SfxFactory = (Tone: ToneModule, out: AudioOut) => SfxVoice;

/** A continuous layer. Sources are built and started lazily on the first level > 0. */
export interface LayerVoice {
  /** Ramp the layer to `level` (0..1) over `seconds`. */
  setLevel(level: number, seconds: number): void;
  dispose(): void;
}
export type LayerFactory = (Tone: ToneModule, out: AudioOut) => LayerVoice;

interface Disposable {
  dispose(): unknown;
}
interface Source {
  start(time?: number): unknown;
  stop(time?: number): unknown;
}

/** The audio graph behind a layer, built on first use. */
export interface LayerGraph {
  output: AudioOut;
  start(time: number): void;
  stop(time: number): void;
  /** Optional level-dependent timbre (e.g. rope creak pitch follows drag speed). */
  modulate?(level: number, seconds: number): void;
  dispose(): void;
}

/** Graph helper: start/stop all `sources`, dispose all `nodes` (sources included). */
export function simpleGraph(output: AudioOut, sources: Source[], nodes: Disposable[]): LayerGraph {
  return {
    output,
    start: (t) => sources.forEach((s) => s.start(t)),
    stop: (t) => sources.forEach((s) => s.stop(t)),
    dispose: () => nodes.forEach((n) => n.dispose()),
  };
}

const STOP_MARGIN_S = 0.25;

/**
 * Wraps a lazily built graph in a level gain. Sources start on the first non-zero level and are
 * stopped once the layer has faded to 0 (they restart when it comes back), so silent layers cost
 * no CPU.
 */
export function createLayer(
  Tone: ToneModule,
  out: AudioOut,
  maxGain: number,
  build: () => LayerGraph,
): LayerVoice {
  const level = new Tone.Gain(0).connect(out);
  let graph: LayerGraph | null = null;
  let running = false;
  let stopTimer: ReturnType<typeof setTimeout> | null = null;

  const clearStop = () => {
    if (stopTimer !== null) clearTimeout(stopTimer);
    stopTimer = null;
  };

  return {
    setLevel(value, seconds) {
      const v = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
      const ramp = Math.max(0.02, seconds);
      if (v > 0) {
        clearStop();
        if (!graph) {
          graph = build();
          graph.output.connect(level);
        }
        if (!running) {
          graph.start(Tone.now());
          running = true;
        }
      } else if (!graph) {
        return; // never started: nothing to fade
      }
      graph.modulate?.(v, ramp);
      level.gain.rampTo(v * maxGain, ramp);
      if (v === 0 && running && stopTimer === null) {
        stopTimer = setTimeout(
          () => {
            stopTimer = null;
            if (graph && running) {
              graph.stop(Tone.now());
              running = false;
            }
          },
          (ramp + STOP_MARGIN_S) * 1000,
        );
      }
    },
    dispose() {
      clearStop();
      if (graph && running) graph.stop(Tone.now());
      graph?.dispose();
      graph = null;
      running = false;
      level.dispose();
    },
  };
}

/**
 * Tracks the temporary nodes of per-shot effects and disposes them once the sound has finished
 * (or immediately when the voice is disposed).
 */
export class ShotPool {
  private readonly live = new Map<ReturnType<typeof setTimeout>, Disposable[]>();

  track(nodes: Disposable[], seconds: number): void {
    const timer = setTimeout(() => {
      this.live.delete(timer);
      nodes.forEach((n) => n.dispose());
    }, seconds * 1000);
    this.live.set(timer, nodes);
  }

  get size(): number {
    return this.live.size;
  }

  dispose(): void {
    for (const [timer, nodes] of this.live) {
      clearTimeout(timer);
      nodes.forEach((n) => n.dispose());
    }
    this.live.clear();
  }
}

/** `n` samples of f(x) for x in [0, 1]. */
export function curve(n: number, f: (x: number, i: number) => number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(f(n === 1 ? 0 : i / (n - 1), i));
  return out;
}

/** Smooth 0 → 1 → 0 window. */
export function hann(x: number): number {
  return Math.sin(Math.PI * Math.min(1, Math.max(0, x))) ** 2;
}

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function pick<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length) % items.length];
}

// ---------------------------------------------------------------------------------------------
// Shared layer builders (used by both light and haunted sets)

export interface WindOptions {
  noise: 'pink' | 'white' | 'brown';
  /** bandpass sweep range (Hz) */
  lo: number;
  hi: number;
  q: number;
  /** sweep LFO rate (Hz) */
  rate: number;
  /** gust LFO rate (Hz) and minimum gust gain */
  gustRate: number;
  gustMin: number;
  maxGain: number;
}

/** Noise → bandpass with a slow LFO on frequency, a slower LFO on gain, gentle auto-pan. */
export function windLayer(Tone: ToneModule, out: AudioOut, o: WindOptions): LayerVoice {
  return createLayer(Tone, out, o.maxGain, () => {
    const noise = new Tone.Noise({ type: o.noise });
    const band = new Tone.Filter({ type: 'bandpass', frequency: (o.lo + o.hi) / 2, Q: o.q });
    const sweep = new Tone.LFO({ frequency: o.rate, min: o.lo, max: o.hi });
    const gust = new Tone.Gain(o.gustMin);
    const gustLfo = new Tone.LFO({ frequency: o.gustRate, min: o.gustMin, max: 1 });
    const pan = new Tone.Panner(0);
    const panLfo = new Tone.LFO({ frequency: o.rate * 0.6, min: -0.45, max: 0.45 });
    sweep.connect(band.frequency);
    gustLfo.connect(gust.gain);
    panLfo.connect(pan.pan);
    noise.chain(band, gust, pan);
    return simpleGraph(
      pan,
      [noise, sweep, gustLfo, panLfo],
      [noise, band, sweep, gust, gustLfo, pan, panLfo],
    );
  });
}

export interface RopeCreakOptions {
  /** oscillator pitch at level 0 / level 1 (Hz) */
  pitch: [number, number];
  /** body bandpass centre at level 0 / level 1 (Hz) */
  band: [number, number];
  highpass: number;
  maxGain: number;
}

/**
 * Rope creak for the clothesline. Level (0..1, drag speed) drives gain (layer shell) plus pitch
 * and filter brightness. Two detune LFOs at unrelated rates make the stick-slip irregular.
 */
export function ropeCreakLayer(Tone: ToneModule, out: AudioOut, o: RopeCreakOptions): LayerVoice {
  return createLayer(Tone, out, o.maxGain, () => {
    const osc = new Tone.Oscillator({ type: 'sawtooth', frequency: o.pitch[0] });
    const wobbleA = new Tone.LFO({ frequency: 7.3, min: -90, max: 90 });
    const wobbleB = new Tone.LFO({ frequency: 2.1, min: -60, max: 60 });
    const hp = new Tone.Filter({ type: 'highpass', frequency: o.highpass });
    const body = new Tone.Filter({ type: 'bandpass', frequency: o.band[0], Q: 6 });
    const flutter = new Tone.Gain(0.6);
    const flutterLfo = new Tone.LFO({ frequency: 11, min: 0.25, max: 1, type: 'triangle' });
    const friction = new Tone.Noise({ type: 'pink' });
    const frictionBand = new Tone.Filter({ type: 'bandpass', frequency: 2200, Q: 1.5 });
    const frictionGain = new Tone.Gain(0.12);
    wobbleA.connect(osc.detune);
    wobbleB.connect(osc.detune);
    flutterLfo.connect(flutter.gain);
    osc.chain(hp, body, flutter);
    friction.chain(frictionBand, frictionGain, flutter);
    const graph = simpleGraph(
      flutter,
      [osc, wobbleA, wobbleB, flutterLfo, friction],
      [osc, wobbleA, wobbleB, hp, body, flutter, flutterLfo, friction, frictionBand, frictionGain],
    );
    graph.modulate = (level, seconds) => {
      if (level <= 0) return;
      osc.frequency.rampTo(o.pitch[0] + (o.pitch[1] - o.pitch[0]) * level, seconds);
      body.frequency.rampTo(o.band[0] + (o.band[1] - o.band[0]) * level, seconds);
    };
    return graph;
  });
}

export interface PadOptions {
  voice: 'fm' | 'am';
  chords: string[][];
  /** One PolySynth per entry, detuned by that many cents (several entries = beating). */
  detune: number[];
  /** dB per PolySynth */
  volume: number;
  cutoff: number;
  reverbDecay: number;
  wet: number;
  maxGain: number;
  velocity: number;
  /** Optional sparse high notes over the chords. */
  sparkle?: string[];
}

/** Slow evolving pad: a 4-chord loop on the Transport (one chord per 2 bars at 60 bpm = 8 s). */
export function padLayer(Tone: ToneModule, out: AudioOut, o: PadOptions): LayerVoice {
  return createLayer(Tone, out, o.maxGain, () => {
    const filter = new Tone.Filter({ type: 'lowpass', frequency: o.cutoff, rolloff: -12, Q: 0.5 });
    const chorus = new Tone.Chorus({ frequency: 0.2, delayTime: 3.5, depth: 0.6, wet: 0.45 }).start();
    const reverb = new Tone.Reverb({ decay: o.reverbDecay, preDelay: 0.05, wet: o.wet });
    filter.chain(chorus, reverb);

    const envelope = { attack: 2.8, decay: 1.5, sustain: 0.75, release: 6 };
    const modulationEnvelope = { attack: 4, decay: 2, sustain: 0.4, release: 6 };
    const synths = o.detune.map((detune) => {
      const s =
        o.voice === 'fm'
          ? new Tone.PolySynth(Tone.FMSynth, {
              harmonicity: 2,
              modulationIndex: 1.2,
              detune,
              oscillator: { type: 'sine' },
              modulation: { type: 'sine' },
              envelope,
              modulationEnvelope,
            })
          : new Tone.PolySynth(Tone.AMSynth, {
              harmonicity: 1.5,
              detune,
              oscillator: { type: 'sine' },
              modulation: { type: 'triangle' },
              envelope,
              modulationEnvelope,
            });
      s.maxPolyphony = 12;
      s.volume.value = o.volume;
      s.connect(filter);
      return s;
    });

    let index = 0;
    const loop = new Tone.Loop((time) => {
      const chord = o.chords[index % o.chords.length];
      index++;
      for (const s of synths) s.triggerAttackRelease(chord, 7, time, o.velocity);
      if (o.sparkle && Math.random() < 0.5) {
        synths[0].triggerAttackRelease(pick(o.sparkle), 3, time + rand(2, 5), o.velocity * 0.4);
      }
    }, '2m');

    return {
      output: reverb,
      start: () => {
        // Start right away instead of waiting for the next 2-bar boundary.
        loop.start(Tone.getTransport().seconds + 0.05);
      },
      stop: (t) => {
        loop.stop();
        for (const s of synths) s.releaseAll(t);
      },
      dispose: () => {
        loop.dispose();
        for (const s of synths) s.dispose();
        filter.dispose();
        chorus.dispose();
        reverb.dispose();
      },
    };
  });
}
