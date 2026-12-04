/**
 * CONTRACT FILE: scene backdrops (Mountains with waterfall, Meadow with sheep, Open space).
 *
 * One full-viewport WebGL canvas (`BackdropHost`, mounted once in the site layout, behind every page) renders the
 * selected scene. The hall and the clothesline canvases are transparent where the sky should show, so the backdrop
 * is visible above the open-roof hall walls and behind the clothesline. 2D pages keep their plain background.
 *
 * A scene is a plain module implementing `BackdropSceneModule`. It builds three.js objects into the host's scene
 * (orthographic camera, see `BackdropContext`) and is driven every frame by `update(frame)`.
 * Day/night: light theme = day, haunted theme = night of the same scene; `frame.night` animates 0..1 over ~2.5 s.
 *
 * Coordinates: the camera looks down -Z. Visible area is x ∈ [-aspect/2, aspect/2], y ∈ [-0.5, 0.5] (height 1 unit).
 * Layers are planes at z ∈ [-10, 0]; nearer layers have larger z and move more with parallax.
 */
import type { OrthographicCamera, Scene, Texture, WebGLRenderer } from 'three';

export type BackdropSceneId = 'mountains' | 'meadow' | 'space';

export const BACKDROP_SCENES: readonly BackdropSceneId[] = ['mountains', 'meadow', 'space'] as const;
export const DEFAULT_SCENE: BackdropSceneId = 'mountains';
/** localStorage key: the visitor's chosen scene. */
export const SCENE_STORAGE_KEY = 'hg:scene';

export const SCENE_LABELS: Record<BackdropSceneId, { title: string; caption: string }> = {
  mountains: { title: 'Mountains', caption: 'A waterfall in the high pass' },
  meadow: { title: 'Meadow', caption: 'An empty field and a few sheep' },
  space: { title: 'Open space', caption: 'Nebulae and distant stars' },
};

export interface BackdropFrame {
  /** seconds since the scene was created (frozen when reduced motion) */
  time: number;
  /** seconds since last frame, clamped to ≤ 1/20 */
  dt: number;
  /** 0 = day (light theme) … 1 = night (haunted theme); eased over ~2.5 s on theme change */
  night: number;
  /** raw pointer in NDC: x right, y up, each −1..1 (0,0 when no pointer) */
  pointer: { x: number; y: number };
  /** pointer smoothed for parallax, −1..1 (always 0,0 under reduced motion) */
  parallax: { x: number; y: number };
  /**
   * Horizontal panorama offset in turns (0..1 wraps), written by the hall from its camera yaw so the landscape turns
   * with the room. 0 on other pages. Scenes repeat horizontally; layer i scrolls by `pan * depthFactor(i)`.
   */
  pan: number;
  /** viewport in CSS px and aspect (= width / height) */
  width: number;
  height: number;
  aspect: number;
  reducedMotion: boolean;
}

export interface BackdropContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: OrthographicCamera;
  /**
   * Loads a texture through the host's loading manager (counts toward the preloader). Picks `.avif` when the browser
   * supports it, else `.webp`: pass the URL without extension, e.g. `/backdrops/mountains/sky-day`.
   */
  loadTexture(urlWithoutExtension: string): Promise<Texture>;
}

/** Where the scene's positional sound source is, for the sound engine (e.g. the waterfall). */
export interface AudioSourceHint {
  /** stereo position −1 (left edge) … 1 (right edge); beyond ±1 = off-screen on that side */
  pan: number;
  /** 0 (far / hidden) … 1 (close / dominant) — drives source gain and low-pass cutoff */
  proximity: number;
}

export interface BackdropSceneInstance {
  update(frame: BackdropFrame): void;
  resize(width: number, height: number, aspect: number): void;
  /** Optional: current position of the positional sound source. Called a few times per second. */
  audioSource?(frame: BackdropFrame): AudioSourceHint | null;
  /** Remove objects from the scene and dispose every geometry, material and texture created. */
  dispose(): void;
}

export interface BackdropSceneModule {
  id: BackdropSceneId;
  create(ctx: BackdropContext): Promise<BackdropSceneInstance>;
}

export function isSceneId(v: unknown): v is BackdropSceneId {
  return v === 'mountains' || v === 'meadow' || v === 'space';
}
