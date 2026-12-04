import fc from 'fast-check';
import { MUTED_KEY, SOUND_PREF_KEY, SoundManager } from './SoundManager';
import { SCENE_BUS_GAIN, SCENE_REVERB_DECAY_S } from './engine';
import { RateLimiter, themeSet } from './layers';
import { SCENE_CROSSFADE_S } from './scenes/policy';
import { fakeRegistry, fakeTransport, type FakeNode } from './testing/fakeTone';

const h = vi.hoisted(() => ({ toneFactory: vi.fn() }));
vi.mock('tone', async () => {
  h.toneFactory();
  const { createFakeTone } = await import('./testing/fakeTone');
  return createFakeTone();
});

type FakeTone = ReturnType<typeof import('./testing/fakeTone').createFakeTone>;
const loadTone = async () => (await import('tone')) as unknown as FakeTone;

let clock = 0;
const makeManager = () => new SoundManager({ now: () => clock });

async function enabledManager(theme: 'light' | 'haunted' = 'light') {
  const m = makeManager();
  await m.enable(theme);
  return m;
}

const masterGain = (): FakeNode => {
  const g = fakeRegistry.ofKind('Gain').find((n) => n.connections.some((c) => c.kind === 'Limiter'));
  if (!g) throw new Error('master gain not built');
  return g;
};
const duckNode = (): FakeNode => fakeRegistry.ofKind('Volume')[0];
const synthTriggers = () => fakeRegistry.ofKind('Synth').flatMap((s) => s.callsOf('triggerAttackRelease'));
const oscillatorAt = (hz: number) => fakeRegistry.ofKind('Oscillator').filter((o) => o.options.frequency === hz);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  fakeRegistry.reset();
  clock = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('enable / disable', () => {
  it('imports tone only on enable, builds limiter → destination and the three buses', async () => {
    const m = makeManager();
    m.play('click');
    m.setLayer('music', 1);
    m.setTheme('haunted');
    m.duck(true);
    expect(h.toneFactory).not.toHaveBeenCalled();
    await m.enable('light');
    expect(h.toneFactory).toHaveBeenCalledTimes(1);
    expect(m.enabled).toBe(true);
    const [limiter] = fakeRegistry.ofKind('Limiter');
    expect(limiter.args[0]).toBe(-1);
    expect(limiter.connections.map((c) => c.kind)).toEqual(['Destination']);
    expect(masterGain().gain.value).toBe(1);
    expect(fakeTransport.bpm.value).toBe(60);
    expect(fakeTransport.start).toHaveBeenCalled();
  });

  it('persists the gate preference: enable writes on, disable writes off', async () => {
    const m = await enabledManager();
    expect(localStorage.getItem(SOUND_PREF_KEY)).toBe('on');
    expect(m.preference).toBe('on');
    m.disable();
    expect(localStorage.getItem(SOUND_PREF_KEY)).toBe('off');
    expect(m.enabled).toBe(false);
  });

  it('notifies subscribers on enable, mute and disable', async () => {
    const m = makeManager();
    const listener = vi.fn();
    const unsubscribe = m.subscribe(listener);
    await m.enable('light');
    m.setMuted(true);
    m.setMuted(true); // unchanged: no extra notification
    m.disable();
    expect(listener).toHaveBeenCalledTimes(3);
    unsubscribe();
    m.setMuted(false);
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('disposes every node on disable', async () => {
    const m = await enabledManager();
    m.play('ui-long');
    m.play('whisper');
    m.setLayer('line-creak', 0.6);
    m.disable();
    vi.advanceTimersByTime(5000);
    const alive = fakeRegistry.nodes.filter((n) => !n.disposed);
    expect(alive.map((n) => n.kind)).toEqual([]);
    expect(fakeTransport.stop).toHaveBeenCalled();
  });

  it('builds one engine for concurrent enable calls', async () => {
    const m = makeManager();
    await Promise.all([m.enable('light'), m.enable('light')]);
    expect(fakeRegistry.ofKind('Limiter')).toHaveLength(1);
  });

  it('stays disabled when disable() runs while enable() is pending', async () => {
    const m = makeManager();
    const pending = m.enable('light');
    m.disable();
    await pending;
    expect(m.enabled).toBe(false);
    expect(fakeRegistry.ofKind('Limiter')).toHaveLength(0);
  });

  it('warns once and stays disabled when the AudioContext cannot start', async () => {
    const Tone = await loadTone();
    Tone.start.mockRejectedValueOnce(new Error('NotAllowedError')).mockRejectedValueOnce(new Error('again'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const m = makeManager();
    await m.enable('light');
    await m.enable('light');
    expect(m.enabled).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(SOUND_PREF_KEY)).toBeNull();
    m.play('click');
    expect(fakeRegistry.ofKind('MembraneSynth')).toHaveLength(0);
  });

  it('gives up when Tone.start() never resolves (autoplay blocked)', async () => {
    vi.useRealTimers();
    const Tone = await loadTone();
    Tone.start.mockReturnValueOnce(new Promise<void>(() => {}));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const m = new SoundManager({ startTimeoutMs: 20 });
    await m.enable('light');
    expect(m.enabled).toBe(false);
  });
});

describe('mute', () => {
  it('persists hg:muted and a fresh manager reads it back', () => {
    const a = makeManager();
    a.setMuted(true);
    expect(localStorage.getItem(MUTED_KEY)).toBe('1');
    expect(makeManager().muted).toBe(true);
    a.setMuted(false);
    expect(localStorage.getItem(MUTED_KEY)).toBe('0');
    expect(makeManager().muted).toBe(false);
  });

  it('applies a stored mute on enable and ramps the master within 100 ms', async () => {
    localStorage.setItem(MUTED_KEY, '1');
    const m = await enabledManager();
    expect(masterGain().gain.value).toBe(0);
    m.setMuted(false);
    expect(masterGain().gain.callsOf('rampTo').at(-1)).toEqual([1, 0.1]);
    m.setMuted(true);
    expect(masterGain().gain.callsOf('rampTo').at(-1)).toEqual([0, 0.1]);
  });

  it('pausing (hidden tab) fades the master and resuming respects mute', async () => {
    const m = await enabledManager();
    m.setPaused(true);
    expect(masterGain().gain.value).toBe(0);
    m.setPaused(false);
    expect(masterGain().gain.value).toBe(1);
    m.setMuted(true);
    m.setPaused(true);
    m.setPaused(false);
    expect(masterGain().gain.value).toBe(0);
  });
});

describe('play', () => {
  it('is a no-op while disabled', () => {
    const m = makeManager();
    m.play('ui-short');
    expect(fakeRegistry.nodes).toHaveLength(0);
  });

  it('is a no-op while muted or paused', async () => {
    const m = await enabledManager();
    m.setMuted(true);
    m.play('ui-short');
    expect(synthTriggers()).toHaveLength(0);
    m.setMuted(false);
    m.setPaused(true);
    m.play('ui-short');
    expect(synthTriggers()).toHaveLength(0);
    m.setPaused(false);
    m.play('ui-short');
    expect(synthTriggers()).toHaveLength(1);
  });

  it('rate-limits identical ids (ui-short ≥ 60 ms) but not different ids', async () => {
    const m = await enabledManager();
    for (const t of [0, 20, 59]) {
      clock = t;
      m.play('ui-short');
    }
    expect(synthTriggers()).toHaveLength(1);
    clock = 60;
    m.play('ui-short');
    m.play('text');
    expect(synthTriggers()).toHaveLength(3);
  });

  it('limits hover creaks to one per 400 ms', async () => {
    const m = await enabledManager('haunted');
    const creaks = () => fakeRegistry.ofKind('Oscillator').filter((o) => o.options.type === 'square' || o.options.type === 'sawtooth').length;
    const before = creaks();
    for (const t of [0, 100, 399]) {
      clock = t;
      m.play('creak');
    }
    expect(creaks() - before).toBe(1);
    clock = 400;
    m.play('creak');
    expect(creaks() - before).toBe(2);
  });

  it('reuses one voice per effect and clamps params', async () => {
    const m = await enabledManager();
    m.play('ui-short', { intensity: 5, rate: 100 });
    clock = 1000;
    m.play('ui-short', { intensity: -1, rate: Number.NaN });
    expect(fakeRegistry.ofKind('Synth')).toHaveLength(1);
    const [[f1, , , v1], [f2, , , v2]] = synthTriggers() as number[][];
    expect(f1).toBeGreaterThan(2500 * 4 * 0.97);
    expect(f1).toBeLessThan(2500 * 4 * 1.03);
    expect(f2).toBeLessThan(2500 * 1.03);
    expect(v1).toBeCloseTo(1);
    expect(v2).toBeCloseTo(0.4);
  });

  it('pans the giggle toward the requested side', async () => {
    const m = await enabledManager('haunted');
    m.play('giggle', { pan: -0.8 });
    const panners = fakeRegistry.ofKind('Panner');
    expect(panners.some((p) => p.pan.callsOf('setValueAtTime').some(([v]) => v === -0.8))).toBe(true);
  });
});

describe('duck', () => {
  it('ramps the music bus to −9 dB and back', async () => {
    const m = await enabledManager();
    m.duck(true);
    expect(duckNode().volume.callsOf('rampTo').at(-1)).toEqual([-9, 0.3]);
    m.duck(false);
    expect(duckNode().volume.callsOf('rampTo').at(-1)).toEqual([0, 0.8]);
  });

  it('sits between the music bus and the master', async () => {
    await enabledManager();
    expect(duckNode().connections).toContain(masterGain());
  });

  it('remembers duck before enable', async () => {
    const m = makeManager();
    m.duck(true);
    await m.enable('light');
    expect(duckNode().volume.value).toBe(-9);
  });
});

describe('themes and layers', () => {
  it('selects the light set on enable(light)', async () => {
    const m = await enabledManager('light');
    const Tone = await loadTone();
    const t = m.layerTargets();
    expect(themeSet('light').every((k) => t[k] > 0)).toBe(true);
    expect(t.drone).toBe(0);
    const pads = fakeRegistry.ofKind('PolySynth').filter((p) => p.args[0] === Tone.FMSynth);
    expect(pads.length).toBeGreaterThan(0);
    expect(fakeRegistry.ofKind('Noise').some((n) => n.options.type === 'pink')).toBe(true);
    expect(oscillatorAt(55)).toHaveLength(0); // no drone built
  });

  it('selects the haunted set on enable(haunted)', async () => {
    const m = await enabledManager('haunted');
    const Tone = await loadTone();
    const t = m.layerTargets();
    expect(t.drone).toBe(1);
    expect(t['wind:haunted']).toBe(1);
    expect(t.room).toBe(0);
    expect(t['music:light']).toBe(0);
    expect(oscillatorAt(55)).toHaveLength(1);
    expect(oscillatorAt(82.4)).toHaveLength(1);
    expect(fakeRegistry.ofKind('Noise').some((n) => n.options.type === 'brown')).toBe(true);
    // the haunted pad (AM) is built, the light FM pad is not
    expect(fakeRegistry.ofKind('PolySynth').every((p) => p.args[0] === Tone.AMSynth)).toBe(true);
  });

  it('remembers setTheme before enable (even while enable is pending)', async () => {
    const m = makeManager();
    m.setTheme('haunted');
    expect(m.currentTheme).toBe('haunted');
    const pending = m.enable('light');
    m.setTheme('haunted');
    await pending;
    expect(m.layerTargets().drone).toBe(1);
    expect(oscillatorAt(55)).toHaveLength(1);
  });

  it('crossfades over 2 s and stops the faded-out sources afterwards', async () => {
    const m = await enabledManager('light');
    const levelGains = () => fakeRegistry.ofKind('Gain').filter((g) => g.args[0] === 0);
    const lightLevels = levelGains();
    m.setTheme('haunted');
    for (const g of lightLevels) expect(g.gain.callsOf('rampTo').at(-1)).toEqual([0, 2]);
    expect(oscillatorAt(55)).toHaveLength(1);
    const room = fakeRegistry.ofKind('Noise').find((n) => n.options.type === 'pink')!;
    expect(room.callsOf('stop')).toHaveLength(0);
    vi.advanceTimersByTime(2300);
    expect(room.callsOf('stop').length).toBeGreaterThan(0);
  });

  it('builds the line-creak layer lazily and follows the theme voicing', async () => {
    const m = await enabledManager('light');
    expect(oscillatorAt(90)).toHaveLength(0);
    m.setLayer('line-creak', 0);
    expect(oscillatorAt(90)).toHaveLength(0);
    m.setLayer('line-creak', 0.5);
    const [osc] = oscillatorAt(90);
    expect(osc.callsOf('start')).toHaveLength(1);
    expect(osc.frequency.callsOf('rampTo').at(-1)).toEqual([135, 0.12]);
    m.setTheme('haunted');
    expect(oscillatorAt(45)).toHaveLength(1); // haunted voicing: lower
  });

  it('ignores setLayer while disabled or muted', async () => {
    const m = makeManager();
    m.setLayer('line-creak', 1);
    expect(fakeRegistry.nodes).toHaveLength(0);
    await m.enable('light');
    m.setMuted(true);
    m.setLayer('line-creak', 1);
    expect(oscillatorAt(90)).toHaveLength(0);
  });
});

describe('RateLimiter', () => {
  it('accepts an event iff it is at least `limit` after the last accepted one', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 500 }), fc.array(fc.integer({ min: 0, max: 200 }), { maxLength: 60 }), (limit, gaps) => {
        let now = 0;
        const rl = new RateLimiter({ a: limit }, () => now);
        let last: number | null = null;
        for (const gap of gaps) {
          now += gap;
          const expected = last === null || now - last >= limit;
          expect(rl.allow('a')).toBe(expected);
          if (expected) last = now;
        }
      }),
    );
  });
});

describe('resumeFromGesture (sound survives a reload)', () => {
  it('re-enables on the first gesture when the visitor chose sound before', async () => {
    localStorage.setItem(SOUND_PREF_KEY, 'on');
    const m = makeManager();
    expect(m.enabled).toBe(false);
    m.resumeFromGesture('haunted');
    await vi.waitFor(() => expect(m.enabled).toBe(true));
    expect(m.currentTheme).toBe('haunted');
  });

  it('never turns sound on for a visitor who chose silence or never answered', async () => {
    const fresh = makeManager();
    fresh.resumeFromGesture('light');
    localStorage.setItem(SOUND_PREF_KEY, 'off');
    const silent = makeManager();
    silent.resumeFromGesture('light');
    await Promise.resolve();
    expect(fresh.enabled).toBe(false);
    expect(silent.enabled).toBe(false);
    expect(h.toneFactory).not.toHaveBeenCalled();
  });

  it('is a cheap no-op while sound is running', async () => {
    const m = await enabledManager();
    const tone = await loadTone();
    const starts = vi.mocked(tone.start).mock.calls.length;
    m.resumeFromGesture('light');
    await Promise.resolve();
    expect(vi.mocked(tone.start).mock.calls.length).toBe(starts);
  });

  it('"in silence" (disable) stores off, so a later gesture stays silent', () => {
    const m = makeManager();
    m.disable();
    expect(localStorage.getItem(SOUND_PREF_KEY)).toBe('off');
    m.resumeFromGesture('light');
    expect(m.enabled).toBe(false);
  });
});

describe('scene soundscapes', () => {
  const sceneBus = (): FakeNode => {
    const master = masterGain();
    const bus = fakeRegistry.ofKind('Gain').find((g) => g.args[0] === SCENE_BUS_GAIN && g.connections.includes(master));
    if (!bus) throw new Error('scene bus not built');
    return bus;
  };
  /** per-scene level gains, in creation order */
  const sceneMixes = () => {
    const bus = sceneBus();
    return fakeRegistry.ofKind('Gain').filter((g) => g.connections.includes(bus));
  };
  const sceneReverbs = () => fakeRegistry.ofKind('Reverb').filter((r) => r.options.decay === SCENE_REVERB_DECAY_S);
  const sawtooths = () => fakeRegistry.ofKind('Oscillator').filter((o) => o.options.type === 'sawtooth').length;
  const sceneManager = () => new SoundManager({ now: () => clock, random: () => 0 });

  it('remembers setScene before enable and fades the scene in on enable', async () => {
    const m = sceneManager();
    m.setScene('mountains');
    expect(fakeRegistry.nodes).toHaveLength(0);
    expect(h.toneFactory).not.toHaveBeenCalled();
    await m.enable('light');
    const [mix] = sceneMixes();
    expect(mix.gain.callsOf('rampTo').at(-1)).toEqual([1, SCENE_CROSSFADE_S]);
    expect(m.debug()?.scene).toMatchObject({ id: 'mountains', night: false, fading: 0 });
    expect(sceneReverbs()).toHaveLength(1);
    // the scene bed replaces room tone and light wind (lowered), the music pad stays
    const t = m.layerTargets();
    expect(t.room).toBeLessThan(0.5);
    expect(t['wind:light']).toBeLessThan(0.5);
    expect(t['music:light']).toBe(1);
  });

  it('crossfades over 2.5 s, builds the new scene and disposes the old one after the fade', async () => {
    const m = sceneManager();
    m.setScene('mountains');
    await m.enable('light');
    m.setScene('space');
    const [oldMix, newMix] = sceneMixes();
    expect(oldMix.gain.callsOf('rampTo').at(-1)).toEqual([0, 2.5]);
    expect(newMix.gain.callsOf('rampTo').at(-1)).toEqual([1, 2.5]);
    expect(m.debug()?.scene).toMatchObject({ id: 'space', fading: 1 });
    expect(oldMix.disposed).toBe(false);
    vi.advanceTimersByTime(2500);
    expect(oldMix.disposed).toBe(false);
    vi.advanceTimersByTime(400);
    expect(oldMix.disposed).toBe(true);
    expect(newMix.disposed).toBe(false);
    expect(m.debug()?.scene.fading).toBe(0);
    expect(sceneReverbs()).toHaveLength(1); // one shared reverb
  });

  it('setScene(null) fades the scene out and restores room tone and wind', async () => {
    const m = sceneManager();
    m.setScene('meadow');
    await m.enable('light');
    m.setScene(null);
    const [mix] = sceneMixes();
    expect(mix.gain.callsOf('rampTo').at(-1)).toEqual([0, 2.5]);
    expect(m.layerTargets().room).toBe(1);
    vi.advanceTimersByTime(3000);
    expect(mix.disposed).toBe(true);
  });

  it('haunted theme switches the scene to its night variant; the drone stays, quieter', async () => {
    const m = sceneManager();
    m.setScene('mountains');
    await m.enable('light');
    m.setTheme('haunted');
    expect(m.debug()?.scene.night).toBe(true);
    const t = m.layerTargets();
    expect(t.drone).toBeGreaterThan(0.3);
    expect(t.drone).toBeLessThan(1);
    // crickets (night layer) are built now
    expect(fakeRegistry.ofKind('Oscillator').some((o) => o.options.frequency === 4650)).toBe(true);
  });

  it('setSceneSource is a no-op while disabled or muted and never creates nodes', async () => {
    const m = sceneManager();
    m.setScene('mountains');
    m.setSceneSource({ pan: 0.3, proximity: 0.9 });
    expect(fakeRegistry.nodes).toHaveLength(0);
    await m.enable('light');
    const count = fakeRegistry.nodes.length;
    const rampedPanners = () =>
      fakeRegistry.ofKind('Panner').filter((p) => p.pan.callsOf('rampTo').some(([v]) => v === 0.3)).length;
    m.setMuted(true);
    m.setSceneSource({ pan: 0.3, proximity: 0.9 });
    expect(rampedPanners()).toBe(0);
    m.setMuted(false);
    for (let i = 0; i < 30; i++) m.setSceneSource({ pan: 0.3, proximity: i / 30 });
    expect(rampedPanners()).toBe(1);
    expect(fakeRegistry.nodes.length).toBe(count);
    expect(m.debug()?.scene.pan).toBeCloseTo(0.3);
  });

  it('schedules one-shots every 8–30 s with setTimeout, paused while muted / hidden / disabled', async () => {
    const m = sceneManager(); // random → 0: every 8 s, first weighted shot (eagle by day)
    m.setScene('mountains');
    await m.enable('light');
    const base = sawtooths();
    vi.advanceTimersByTime(7999);
    expect(sawtooths()).toBe(base);
    vi.advanceTimersByTime(1);
    expect(m.debug()?.scene.lastShot).toBe('eagle');
    const afterFirst = sawtooths();
    expect(afterFirst).toBeGreaterThan(base);

    m.setMuted(true);
    expect(m.debug()?.oneShots).toBe(false);
    vi.advanceTimersByTime(60_000);
    expect(sawtooths()).toBe(afterFirst);
    m.setMuted(false);
    m.setPaused(true);
    vi.advanceTimersByTime(60_000);
    expect(sawtooths()).toBe(afterFirst);
    m.setPaused(false);
    vi.advanceTimersByTime(8000);
    expect(sawtooths()).toBeGreaterThan(afterFirst);
    expect(fakeTransport.start).toHaveBeenCalled(); // Transport untouched by the scheduler

    m.disable();
    const settled = sawtooths();
    vi.advanceTimersByTime(60_000);
    expect(sawtooths()).toBe(settled);
  });

  it('disposes every scene node (active, fading, reverb) on disable', async () => {
    const m = sceneManager();
    m.setScene('meadow');
    await m.enable('haunted');
    vi.advanceTimersByTime(8000); // a one-shot
    m.setScene('space');
    m.setSceneSource({ pan: -0.5, proximity: 0.5 });
    m.disable();
    vi.advanceTimersByTime(5000);
    expect(fakeRegistry.nodes.filter((n) => !n.disposed).map((n) => n.kind)).toEqual([]);
  });

  it('debug() exposes the scene bus level and meter', async () => {
    const m = sceneManager();
    m.setScene('space');
    await m.enable('light');
    const d = m.debug()!;
    expect(d.buses.scene).toBe(SCENE_BUS_GAIN);
    expect(d.meters.scene).toBe(-Infinity);
    expect(fakeRegistry.ofKind('Meter')).toHaveLength(5);
  });
});
