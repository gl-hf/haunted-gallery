import fc from 'fast-check';
import { LAYER_KEYS, LAYERS, layerTargets, themeSet } from '../layers';
import { createFakeTone, fakeRegistry, type FakeNode } from '../testing/fakeTone';
import type { SfxId } from '../types';
import { MAX_SHOTS, type AudioOut, type ShotParams, type ToneModule } from './common';
import { LAYER_PATCHES, SFX_PATCHES } from './index';

const fake = createFakeTone();
const Tone = fake as unknown as ToneModule;
const P: ShotParams = { intensity: 0.7, rate: 1, pan: null };

let out: FakeNode;
const created = () => fakeRegistry.nodes.filter((n) => n !== out);

beforeEach(() => {
  vi.useFakeTimers();
  fakeRegistry.reset();
  out = new fake.Gain(1) as unknown as FakeNode;
});
afterEach(() => vi.useRealTimers());

const SFX_IDS = Object.keys(SFX_PATCHES) as SfxId[];

describe('one-shot patches', () => {
  it.each(SFX_IDS)('%s triggers, and dispose frees every node it created', (id) => {
    const voice = SFX_PATCHES[id](Tone, out as unknown as AudioOut);
    voice.trigger(0, P);
    voice.trigger(0.5, { intensity: 0, rate: 1.5, pan: 0.4 });
    expect(created().length).toBeGreaterThan(0);
    const scheduled = created().some((n) => n.calls.length > 0 || hasAutomation(n));
    expect(scheduled).toBe(true);
    voice.dispose();
    expect(created().filter((n) => !n.disposed).map((n) => n.kind)).toEqual([]);
  });

  it.each(['creak', 'whisper'] as const)('%s frees its per-shot nodes after the sound ends', (id) => {
    const voice = SFX_PATCHES[id](Tone, out as unknown as AudioOut);
    voice.trigger(0, P);
    expect(created().some((n) => !n.disposed)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(created().filter((n) => !n.disposed)).toHaveLength(0);
    voice.dispose();
  });

  it.each(['creak', 'whisper'] as const)('%s caps concurrent shots at MAX_SHOTS', (id) => {
    const voice = SFX_PATCHES[id](Tone, out as unknown as AudioOut);
    for (let i = 0; i < MAX_SHOTS + 3; i++) voice.trigger(i * 0.01, P);
    expect(fakeRegistry.ofKind(id === 'creak' ? 'Oscillator' : 'Noise')).toHaveLength(MAX_SHOTS);
    voice.dispose();
  });

  it('creak pitch follows params.rate', () => {
    const voice = SFX_PATCHES.creak(Tone, out as unknown as AudioOut);
    voice.trigger(0, { intensity: 1, rate: 2, pan: null });
    const [osc] = fakeRegistry.ofKind('Oscillator');
    expect(osc.options.frequency as number).toBeGreaterThanOrEqual(170);
    expect(osc.options.frequency as number).toBeLessThanOrEqual(250);
    voice.dispose();
  });
});

function hasAutomation(n: FakeNode): boolean {
  return [n.gain, n.frequency, n.pan, n.volume].some((p) => p.calls.length > 0);
}

describe('layer patches', () => {
  it.each(LAYER_KEYS)('%s builds lazily, starts/stops its sources and disposes cleanly', (key) => {
    const layer = LAYER_PATCHES[key](Tone, out as unknown as AudioOut);
    const shell = created(); // just the level gain
    expect(shell.map((n) => n.kind)).toEqual(['Gain']);

    layer.setLevel(0, 0.4); // never started: stays unbuilt
    expect(created()).toHaveLength(1);

    layer.setLevel(1, 0.4);
    const sources = created().filter((n) => ['Noise', 'Oscillator', 'Loop'].includes(n.kind));
    expect(sources.length).toBeGreaterThan(0);
    for (const s of sources) expect(s.callsOf('start')).toHaveLength(1);
    const [level] = shell;
    expect(level.gain.callsOf('rampTo').at(-1)?.[1]).toBe(0.4);

    layer.setLevel(0, 0.4);
    vi.advanceTimersByTime(1000);
    for (const s of sources) expect(s.callsOf('stop').length).toBeGreaterThan(0);

    layer.setLevel(0.5, 0.2); // comes back: restarts, no rebuild
    for (const s of sources) expect(s.callsOf('start')).toHaveLength(2);
    expect(created().filter((n) => ['Noise', 'Oscillator', 'Loop'].includes(n.kind))).toHaveLength(sources.length);

    layer.dispose();
    expect(created().filter((n) => !n.disposed).map((n) => n.kind)).toEqual([]);
  });

  it('the music pad plays a four-chord loop on the transport', () => {
    const layer = LAYER_PATCHES['music:light'](Tone, out as unknown as AudioOut);
    layer.setLevel(1, 2);
    const [loop] = fakeRegistry.ofKind('Loop');
    expect(loop.args[1]).toBe('2m');
    const tick = loop.args[0] as (time: number) => void;
    const [pad] = fakeRegistry.ofKind('PolySynth');
    for (let i = 0; i < 5; i++) tick(i * 8);
    const chords = pad
      .callsOf('triggerAttackRelease')
      .filter(([notes]) => Array.isArray(notes))
      .map(([notes]) => (notes as string[]).join(' '));
    expect(new Set(chords).size).toBe(4);
    expect(chords[4]).toBe(chords[0]);
    layer.dispose();
  });
});

describe('layer policy', () => {
  it('light = music + room + wind; haunted = drone + wind + lowered music', () => {
    expect(themeSet('light').sort()).toEqual(['music:light', 'room', 'wind:light'].sort());
    expect(themeSet('haunted').sort()).toEqual(['drone', 'music:haunted', 'wind:haunted'].sort());
    expect(layerTargets('haunted', { music: 1, room: 1, wind: 1, drone: 1, 'line-creak': 0 })['music:haunted']).toBeLessThan(1);
  });

  it('targets stay in [0, 1] and only the active theme variant of a layer is audible', () => {
    const level = fc.double({ min: -2, max: 3, noNaN: true });
    fc.assert(
      fc.property(
        fc.constantFrom('light' as const, 'haunted' as const),
        fc.record({ music: level, room: level, wind: level, drone: level, 'line-creak': level }),
        (theme, levels) => {
          const t = layerTargets(theme, levels);
          for (const key of LAYER_KEYS) {
            expect(t[key]).toBeGreaterThanOrEqual(0);
            expect(t[key]).toBeLessThanOrEqual(1);
            if (LAYERS[key].weight[theme] === 0) expect(t[key]).toBe(0);
          }
        },
      ),
    );
  });
});
