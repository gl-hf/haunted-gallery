/**
 * SoundManager: the policy side of the sound engine (opt-in, mute, pause, theme, rate limits).
 *
 * Tone.js is imported only inside `enable()`: importing it creates an AudioContext, and the
 * site must not create one before the user opts in through the sound gate.
 */
import { isSceneId, type AudioSourceHint, type BackdropSceneId } from '@/backdrop/contracts';
import type { Theme } from '@/lib/theme';
import type { Engine } from './engine';
import { SCENE_CROSSFADE_S } from './scenes/policy';
import { OneShotScheduler } from './scenes/scheduler';
import {
  LAYER_KEYS,
  LAYER_RAMP_S,
  LAYERS,
  RateLimiter,
  SFX_MIN_INTERVAL_MS,
  THEME_CROSSFADE_S,
  clamp01,
  defaultLayerLevels,
  layerTargets,
  type LayerKey,
} from './layers';
import type { LayerId, PlayParams, SfxId, SoundApi } from './types';

/** 'on' | 'off': the user's last answer at the sound gate. */
export const SOUND_PREF_KEY = 'hg:sound';
/** '1' | '0' */
export const MUTED_KEY = 'hg:muted';

export type SoundPreference = 'on' | 'off';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export interface SoundManagerOptions {
  /** Clock for rate limiting (ms). Defaults to performance.now / Date.now. */
  now?: () => number;
  /** Defaults to window.localStorage when available. */
  storage?: KeyValueStorage | null;
  /** Give up if the AudioContext has not started after this long (ms). */
  startTimeoutMs?: number;
  /** Random source for the scene one-shot scheduler (delay + choice). Defaults to Math.random. */
  random?: () => number;
}

/** Steering (haunted-mode.md): mute reaches silence within 100 ms. */
const MUTE_RAMP_S = 0.1;
const PAUSE_RAMP_S = 0.3;
const START_TIMEOUT_MS = 4000;

function defaultStorage(): KeyValueStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // storage blocked (privacy mode, sandboxed iframe)
  }
}

function defaultNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export class SoundManager implements SoundApi {
  private _enabled = false;
  private _muted: boolean;
  private paused = false;
  private ducked = false;
  private theme: Theme = 'light';
  private readonly levels: Record<LayerId, number> = defaultLayerLevels();
  private readonly listeners = new Set<() => void>();
  private readonly limiter: RateLimiter<SfxId>;
  private readonly storage: KeyValueStorage | null;
  private readonly startTimeoutMs: number;
  private engine: Engine | null = null;
  private enabling: Promise<void> | null = null;
  /** Bumped by disable() so an in-flight enable() can tell it was cancelled. */
  private generation = 0;
  private warned = false;
  private offState: (() => void) | null = null;
  private scene: BackdropSceneId | null = null;
  private readonly random: () => number;
  private readonly scheduler: OneShotScheduler;

  constructor(options: SoundManagerOptions = {}) {
    this.storage = options.storage === undefined ? defaultStorage() : options.storage;
    this.limiter = new RateLimiter(SFX_MIN_INTERVAL_MS, options.now ?? defaultNow);
    this.startTimeoutMs = options.startTimeoutMs ?? START_TIMEOUT_MS;
    this._muted = this.read(MUTED_KEY) === '1';
    this.random = options.random ?? Math.random;
    this.scheduler = new OneShotScheduler(() => this.fireSceneOneShot(), this.random);
  }

  /** Scene soundscape as last set by setScene (null = none). */
  get currentScene(): BackdropSceneId | null {
    return this.scene;
  }

  get enabled(): boolean {
    return this._enabled;
  }

  get muted(): boolean {
    return this._muted;
  }

  /** The user's stored gate answer, or null if they never answered. */
  get preference(): SoundPreference | null {
    const v = this.read(SOUND_PREF_KEY);
    return v === 'on' || v === 'off' ? v : null;
  }

  /** Current theme (as last set by enable/setTheme). */
  get currentTheme(): Theme {
    return this.theme;
  }

  enable(theme: Theme): Promise<void> {
    this.theme = theme;
    if (this._enabled) {
      this.applyLayers(THEME_CROSSFADE_S);
      this.applySceneNight();
      return Promise.resolve();
    }
    if (!this.enabling) {
      this.enabling = this.start().finally(() => {
        this.enabling = null;
      });
    }
    return this.enabling;
  }

  private async start(): Promise<void> {
    const gen = this.generation;
    try {
      const [Tone, { createEngine }] = await Promise.all([
        import('tone'),
        import('./engine'),
      ]);
      // Resumes the AudioContext. Rejects/hangs if the browser refuses (no user gesture).
      await withTimeout(Tone.start(), this.startTimeoutMs, 'AudioContext did not start');
      if (gen !== this.generation) return; // disable() was called meanwhile
      this.engine = createEngine(Tone, {
        master: this.masterTarget(),
        ducked: this.ducked,
        night: this.theme === 'haunted',
      });
      // The browser/OS may suspend the context later (device switch, long background tab, iOS
      // interruption). Surface it to subscribers (mute icon, dev overlay); the next gesture resumes it.
      this.offState = this.engine.onStateChange(() => this.notify());
      this._enabled = true;
      this.write(SOUND_PREF_KEY, 'on');
      // A scene chosen before opt-in fades in with the rest of the ambience.
      if (this.scene) this.engine.setScene(this.scene, SCENE_CROSSFADE_S);
      this.applyLayers(THEME_CROSSFADE_S);
      this.syncScheduler();
      this.notify();
    } catch (err) {
      this.warnOnce('enable failed, staying silent', err);
      // A later gesture may try again (`enabling` is cleared); warnOnce keeps the console quiet.
      this.teardown();
    }
  }

  /**
   * Call from any user gesture (pointerdown / keydown). Two jobs:
   *  - after a reload the gate is skipped (`hg:entered`), so a visitor who chose sound gets it back on
   *    their first interaction instead of silently losing it;
   *  - if the browser/OS suspended the AudioContext (device change, Bluetooth, long background), resume it.
   * Never turns sound on for a visitor who chose silence or never answered.
   */
  resumeFromGesture(theme: Theme): void {
    if (this._enabled) {
      if (this.engine && !this.engine.isRunning()) {
        void this.engine.resume().catch((err: unknown) => this.warnOnce('resume failed', err));
      }
      return;
    }
    if (this.preference === 'on' && !this.enabling) void this.enable(theme);
  }

  disable(): void {
    this.generation++;
    const wasEnabled = this._enabled;
    this.teardown();
    this.write(SOUND_PREF_KEY, 'off');
    if (wasEnabled) this.notify();
  }

  private teardown(): void {
    this.scheduler.stop();
    this.offState?.();
    this.offState = null;
    this.engine?.dispose();
    this.engine = null;
    this._enabled = false;
    this.levels['line-creak'] = 0;
    this.limiter.reset();
  }

  setMuted(muted: boolean): void {
    if (muted === this._muted) return;
    this._muted = muted;
    this.write(MUTED_KEY, muted ? '1' : '0');
    this.engine?.setMaster(this.masterTarget(), MUTE_RAMP_S);
    this.syncScheduler();
    this.notify();
  }

  /** Tab hidden → fade the master out; visible → back (unless muted). Not persisted. */
  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    this.engine?.setMaster(this.masterTarget(), PAUSE_RAMP_S);
    this.syncScheduler();
    // Coming back to the tab: browsers that suspended the context while hidden allow resume() without a new
    // gesture once the page has been activated. If they refuse, the next pointerdown retries.
    if (!paused && this.engine && !this.engine.isRunning()) {
      void this.engine.resume().catch(() => undefined);
    }
  }

  /** AudioContext state, or 'none' before opt-in. */
  get contextState(): string {
    return this.engine?.contextState() ?? 'none';
  }

  /** Dev overlay snapshot (null while disabled). */
  debug():
    | (ReturnType<Engine['debug']> & { paused: boolean; ducked: boolean; theme: Theme; oneShots: boolean })
    | null {
    if (!this.engine) return null;
    return {
      ...this.engine.debug(),
      paused: this.paused,
      ducked: this.ducked,
      theme: this.theme,
      oneShots: this.scheduler.running,
    };
  }

  play(id: SfxId, params?: PlayParams): void {
    if (!this.engine || !this._enabled || this._muted || this.paused) return;
    if (!(id in SFX_MIN_INTERVAL_MS) || !this.limiter.allow(id)) return;
    const rate = params?.rate;
    const pan = params?.pan;
    try {
      this.engine.play(id, {
        intensity: params?.intensity === undefined ? 1 : clamp01(params.intensity),
        rate: rate !== undefined && Number.isFinite(rate) ? Math.min(4, Math.max(0.25, rate)) : 1,
        pan: pan !== undefined && Number.isFinite(pan) ? Math.min(1, Math.max(-1, pan)) : null,
      });
    } catch (err) {
      this.warnOnce(`play('${id}') failed`, err);
    }
  }

  setLayer(id: LayerId, intensity: number): void {
    // No-op while disabled or muted (steering rule); the master is silent anyway.
    if (!this.engine || !this._enabled || this._muted || !(id in LAYER_RAMP_S)) return;
    this.levels[id] = clamp01(intensity);
    this.applyLayers(LAYER_RAMP_S[id], id);
  }

  duck(on: boolean): void {
    if (on === this.ducked) return;
    this.ducked = on;
    this.engine?.setDuck(on);
  }

  setTheme(theme: Theme): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.applyLayers(THEME_CROSSFADE_S);
    this.applySceneNight();
  }

  setScene(scene: BackdropSceneId | null): void {
    if (scene !== null && !isSceneId(scene)) return;
    if (scene === this.scene) return;
    this.scene = scene;
    if (this.engine) {
      try {
        this.engine.setScene(scene, SCENE_CROSSFADE_S);
      } catch (err) {
        this.warnOnce('scene switch failed', err);
      }
      // room tone / generic wind / drone follow whether a scene plays
      this.applyLayers(SCENE_CROSSFADE_S);
    }
    this.syncScheduler();
  }

  setSceneSource(hint: AudioSourceHint | null): void {
    // Hot path (~10×/s): plain checks, then a few param ramps inside the engine. Never builds nodes.
    if (!this.engine || !this._enabled || this._muted || this.paused || this.scene === null) return;
    try {
      this.engine.setSceneSource(hint);
    } catch (err) {
      this.warnOnce('scene source update failed', err);
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Current target level per internal layer key (diagnostics / tests). */
  layerTargets(): Record<LayerKey, number> {
    return layerTargets(this.theme, this.levels, this.scene !== null);
  }

  // -------------------------------------------------------------------------------------------

  private masterTarget(): number {
    return this._muted || this.paused ? 0 : 1;
  }

  private applySceneNight(): void {
    try {
      this.engine?.setSceneNight(this.theme === 'haunted', SCENE_CROSSFADE_S);
    } catch (err) {
      this.warnOnce('scene night switch failed', err);
    }
  }

  /** One-shots run only while they can be heard: enabled, unmuted, tab visible, a scene set. */
  private syncScheduler(): void {
    this.scheduler.setRunning(
      this.engine !== null && this._enabled && !this._muted && !this.paused && this.scene !== null,
    );
  }

  private fireSceneOneShot(): void {
    try {
      this.engine?.sceneOneShot(this.random());
    } catch (err) {
      this.warnOnce('scene one-shot failed', err);
    }
  }

  private applyLayers(seconds: number, only?: LayerId): void {
    if (!this.engine) return;
    const targets = layerTargets(this.theme, this.levels, this.scene !== null);
    try {
      for (const key of LAYER_KEYS) {
        if (only && LAYERS[key].id !== only) continue;
        this.engine.setLayer(key, targets[key], seconds);
      }
    } catch (err) {
      this.warnOnce('layer update failed', err);
    }
  }

  private notify(): void {
    for (const l of [...this.listeners]) l();
  }

  private warnOnce(message: string, err: unknown): void {
    if (this.warned) return;
    this.warned = true;
    console.warn(`[sound] ${message}:`, err);
  }

  private read(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: string): void {
    try {
      this.storage?.setItem(key, value);
    } catch {
      /* storage full or blocked: preference just isn't remembered */
    }
  }
}
