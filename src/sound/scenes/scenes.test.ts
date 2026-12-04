import { BACKDROP_SCENES } from '@/backdrop/contracts';
import type { AudioOut, ToneModule } from '../patches/common';
import { createFakeTone, fakeRegistry, type FakeNode } from '../testing/fakeTone';
import { SCENE_PATCHES } from './index';
import { MEADOW_SPEC } from './meadow';
import { MOUNTAINS_SPEC } from './mountains';
import { SPACE_SPEC } from './space';

const fake = createFakeTone();
const Tone = fake as unknown as ToneModule;

let dry: FakeNode;
let far: FakeNode;
const outs = () => ({ dry: dry as unknown as AudioOut, far: far as unknown as AudioOut });
const created = () => fakeRegistry.nodes.filter((n) => n !== dry && n !== far);
const alive = () => created().filter((n) => !n.disposed);
/** the scene's own level gains: connected straight to the outs */
const mixes = () => created().filter((n) => n.kind === 'Gain' && (n.connections.includes(dry) || n.connections.includes(far)));
const cricketOscs = () => fakeRegistry.ofKind('Oscillator').filter((o) => o.options.frequency === 4650);

beforeEach(() => {
  vi.useFakeTimers();
  fakeRegistry.reset();
  dry = new fake.Gain(1) as unknown as FakeNode;
  far = new fake.Gain(1) as unknown as FakeNode;
});
afterEach(() => vi.useRealTimers());

const SPECS = { mountains: MOUNTAINS_SPEC, meadow: MEADOW_SPEC, space: SPACE_SPEC } as const;

describe.each(BACKDROP_SCENES)('%s soundscape', (id) => {
  it('builds bed + source, starts its sources, and fades with setLevel', () => {
    const voice = SCENE_PATCHES[id](Tone, outs(), { night: false });
    const sources = created().filter((n) => ['Noise', 'Oscillator', 'FMOscillator', 'LFO'].includes(n.kind));
    expect(sources.length).toBeGreaterThan(2);
    for (const s of sources) expect(s.callsOf('start')).toHaveLength(1);
    const [mix, farMix] = mixes();
    expect(mix.gain.value).toBe(0);
    voice.setLevel(1, 2.5);
    expect(mix.gain.callsOf('rampTo').at(-1)).toEqual([1, 2.5]);
    expect(farMix.gain.callsOf('rampTo').at(-1)).toEqual([1, 2.5]);
    voice.dispose();
  });

  it('setSource only ramps params (no new nodes) and skips negligible changes', () => {
    const voice = SCENE_PATCHES[id](Tone, outs(), { night: false });
    const before = fakeRegistry.nodes.length;
    const panner = () => created().filter((n) => n.kind === 'Panner');
    const rampCount = () => created().reduce((sum, n) => sum + n.gain.calls.length + n.pan.calls.length + n.frequency.calls.length, 0);
    voice.setSource({ pan: 0.4, proximity: 0.8 });
    const after = rampCount();
    voice.setSource({ pan: 0.4001, proximity: 0.8001 });
    expect(rampCount()).toBe(after);
    for (let i = 0; i < 50; i++) voice.setSource({ pan: Math.sin(i), proximity: (i % 10) / 10 });
    voice.setSource(null);
    expect(fakeRegistry.nodes.length).toBe(before);
    expect(panner().some((p) => p.pan.callsOf('rampTo').some(([v]) => v === 0.4))).toBe(true);
    expect(voice.source).toMatchObject({ pan: 0, proximity: 0 });
    voice.dispose();
  });

  it('fires every one-shot of both variants, and dispose frees every node', () => {
    const spec = SPECS[id];
    const voice = SCENE_PATCHES[id](Tone, outs(), { night: false });
    const fired = new Set<string>();
    for (const night of [false, true]) {
      voice.setNight(night, 2.5);
      for (let i = 0; i < 40; i++) {
        const shot = voice.oneShot((i + 0.5) / 40);
        expect(shot).not.toBeNull();
        const w = night ? spec.weights.night : spec.weights.day;
        expect((w as Record<string, number>)[shot!]).toBeGreaterThan(0);
        fired.add(shot!);
        vi.advanceTimersByTime(5000); // per-shot nodes are released after the sound
      }
    }
    const expected = Object.keys(spec.shots).filter(
      (k) => (spec.weights.day as Record<string, number>)[k] > 0 || (spec.weights.night as Record<string, number>)[k] > 0,
    );
    expect([...fired].sort()).toEqual(expected.sort());
    voice.dispose();
    expect(alive().map((n) => n.kind)).toEqual([]);
  });
});

describe('night variants', () => {
  it.each(['mountains', 'meadow'] as const)('%s builds crickets lazily at night and stops them by day', (id) => {
    const voice = SCENE_PATCHES[id](Tone, outs(), { night: false });
    expect(cricketOscs()).toHaveLength(0);
    voice.setNight(true, 2.5);
    expect(voice.night).toBe(true);
    const [osc] = cricketOscs();
    expect(osc.callsOf('start')).toHaveLength(1);
    voice.setNight(false, 2.5);
    vi.advanceTimersByTime(3000);
    expect(osc.callsOf('stop').length).toBeGreaterThan(0);
    voice.dispose();
  });

  it('a scene created at night starts with crickets and darker filters', () => {
    const voice = SCENE_PATCHES.mountains(Tone, outs(), { night: true });
    expect(cricketOscs()).toHaveLength(1);
    const lowpasses = fakeRegistry.ofKind('Filter').filter((f) => f.options.type === 'lowpass');
    expect(lowpasses.some((f) => f.options.frequency === 1800)).toBe(true); // wind tone at night
    voice.dispose();
  });

  it('day mountains never pick the owl; night mountains never pick the eagle or birds', () => {
    const day = MOUNTAINS_SPEC.weights.day;
    const night = MOUNTAINS_SPEC.weights.night;
    expect(day.owl).toBe(0);
    expect(night.eagle).toBe(0);
    expect(night.birds).toBe(0);
    expect(MEADOW_SPEC.weights.night.song).toBe(0);
    expect(MEADOW_SPEC.weights.night.owl).toBeGreaterThan(0);
  });
});

describe('waterfall', () => {
  it('maps proximity to gain and low-pass, pan clamped, extra low-pass off-screen', () => {
    const voice = SCENE_PATCHES.mountains(Tone, outs(), { night: false });
    voice.setSource({ pan: 1.6, proximity: 1 });
    const lp = fakeRegistry.ofKind('Filter').filter((f) => f.options.type === 'lowpass' && f.options.rolloff === -24 && f.options.Q === 0.4);
    expect(lp).toHaveLength(1);
    expect(lp[0].frequency.callsOf('rampTo').at(-1)?.[0]).toBeCloseTo(6600);
    const panners = fakeRegistry.ofKind('Panner').filter((p) => p.pan.callsOf('rampTo').length > 0);
    expect(panners.at(-1)!.pan.callsOf('rampTo').at(-1)?.[0]).toBe(1);
    voice.dispose();
  });
});
