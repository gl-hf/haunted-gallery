/**
 * Test-only stand-in for the 'tone' module. Every class records its construction, method calls
 * and param automation in `fakeRegistry` so tests can assert on the graph without Web Audio.
 * Never imported by site code.
 */
import { vi } from 'vitest';

export interface FakeCall {
  method: string;
  args: unknown[];
}

const PARAM_METHODS = [
  'rampTo',
  'linearRampTo',
  'exponentialRampTo',
  'targetRampTo',
  'setValueAtTime',
  'linearRampToValueAtTime',
  'exponentialRampToValueAtTime',
  'setValueCurveAtTime',
  'setTargetAtTime',
  'cancelScheduledValues',
  'cancelAndHoldAtTime',
] as const;

export class FakeParam {
  value: number;
  readonly calls: FakeCall[] = [];

  constructor(value = 0) {
    this.value = value;
    for (const m of PARAM_METHODS) {
      (this as unknown as Record<string, unknown>)[m] = (...args: unknown[]) => {
        this.calls.push({ method: m, args });
        if (m !== 'cancelScheduledValues' && m !== 'cancelAndHoldAtTime' && typeof args[0] === 'number') {
          this.value = args[0];
        }
        return this;
      };
    }
  }

  callsOf(method: string): unknown[][] {
    return this.calls.filter((c) => c.method === method).map((c) => c.args);
  }
}

export const fakeRegistry = {
  nodes: [] as FakeNode[],
  reset() {
    this.nodes.length = 0;
  },
  ofKind(kind: string): FakeNode[] {
    return this.nodes.filter((n) => n.kind === kind);
  },
};

const NODE_METHODS = [
  'start',
  'stop',
  'triggerAttack',
  'triggerRelease',
  'triggerAttackRelease',
  'releaseAll',
  'set',
] as const;

export class FakeNode {
  readonly kind: string;
  readonly args: unknown[];
  readonly calls: FakeCall[] = [];
  readonly connections: FakeNode[] = [];
  disposed = false;
  maxPolyphony = 32;
  mute = false;
  min = 0;
  max = 1;
  gain = new FakeParam(1);
  volume = new FakeParam(0);
  frequency = new FakeParam(440);
  detune = new FakeParam(0);
  Q = new FakeParam(1);
  pan = new FakeParam(0);
  depth = new FakeParam(0);
  wet = new FakeParam(1);
  amplitude = new FakeParam(1);
  modulationIndex = new FakeParam(1);
  harmonicity = new FakeParam(1);
  readonly context = {};
  /** Meter reading (dBFS); tests may overwrite it. */
  meterValue = -Infinity;
  getValue() {
    return this.meterValue;
  }

  constructor(kind: string, args: unknown[]) {
    this.kind = kind;
    this.args = args;
    const [first] = args;
    if (typeof first === 'number') {
      if (kind === 'Gain') this.gain.value = first;
      if (kind === 'Volume') this.volume.value = first;
      if (kind === 'Panner') this.pan.value = first;
    }
    for (const m of NODE_METHODS) {
      (this as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => {
        this.calls.push({ method: m, args: a });
        return this;
      };
    }
    fakeRegistry.nodes.push(this);
  }

  /** First constructor argument when it is an options object. */
  get options(): Record<string, unknown> {
    const [first] = this.args;
    if (first && typeof first === 'object') return first as Record<string, unknown>;
    const [, second] = this.args;
    return second && typeof second === 'object' ? (second as Record<string, unknown>) : {};
  }

  callsOf(method: string): unknown[][] {
    return this.calls.filter((c) => c.method === method).map((c) => c.args);
  }

  connect(dest: unknown) {
    if (dest instanceof FakeNode) this.connections.push(dest);
    return this;
  }
  chain(...nodes: unknown[]) {
    [this as unknown, ...nodes].forEach((from, i) => {
      if (from instanceof FakeNode && i < nodes.length) from.connect(nodes[i]);
    });
    return this;
  }
  fan(...nodes: unknown[]) {
    nodes.forEach((n) => this.connect(n));
    return this;
  }
  toDestination() {
    this.connections.push(destination);
    return this;
  }
  disconnect() {
    this.connections.length = 0;
    return this;
  }
  dispose() {
    this.disposed = true;
    return this;
  }
}

function nodeClass(kind: string) {
  return class extends FakeNode {
    constructor(...args: unknown[]) {
      super(kind, args);
    }
  };
}

const destination = new FakeNode('Destination', []);
fakeRegistry.reset(); // the destination is not part of any test graph

export const fakeTransport = {
  bpm: new FakeParam(120),
  seconds: 0,
  state: 'stopped' as 'started' | 'stopped',
  start: vi.fn(function start() {
    fakeTransport.state = 'started';
    return fakeTransport;
  }),
  stop: vi.fn(function stop() {
    fakeTransport.state = 'stopped';
    return fakeTransport;
  }),
  cancel: vi.fn(() => fakeTransport),
};

const KINDS = [
  'Gain',
  'Volume',
  'Limiter',
  'Filter',
  'Panner',
  'Noise',
  'Oscillator',
  'FMOscillator',
  'LFO',
  'Meter',
  'Tremolo',
  'Chorus',
  'Reverb',
  'Vibrato',
  'FeedbackDelay',
  'Synth',
  'FMSynth',
  'AMSynth',
  'MembraneSynth',
  'NoiseSynth',
  'PolySynth',
  'Loop',
] as const;

export function createFakeTone() {
  const classes = Object.fromEntries(KINDS.map((k) => [k, nodeClass(k)])) as Record<
    (typeof KINDS)[number],
    ReturnType<typeof nodeClass>
  >;
  return {
    ...classes,
    start: vi.fn(async () => {}),
    now: () => 0,
    getTransport: () => fakeTransport,
    getDestination: () => destination,
    getContext: () => ({ state: 'running' }),
  };
}
