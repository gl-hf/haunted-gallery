# Design — scene-backdrops

## Overview

A single framework-free backdrop runtime (`src/backdrop/runtime.ts`) owns one `WebGLRenderer`, an orthographic camera
and a frame loop. `BackdropHost`, mounted once in the site layout, gives it a fixed full-viewport canvas behind the page
and feeds it the theme (night), reduced motion, pointer and the hall's panorama offset. The selected scene is a lazily
imported module (`src/backdrop/scenes/<id>.ts`) that adds a handful of textured quads and shader quads to the runtime's
scene. The hall and the clothesline render on transparent canvases, so the landscape shows above the open-roof hall and
behind the line. Scene sound is a per-scene Tone.js soundscape driven by the backdrop's positional source.

All art is generated: layer textures come from seeded procedural SVG rendered by `sharp` to AVIF + WebP; sheep, birds,
stars, the planet and the night sky are generated sprites or shaders. Nothing is hand-painted, sampled or downloaded
from third parties.

## Architecture

### Modules and data flow

```mermaid
flowchart LR
  subgraph Layout["(site)/layout.tsx (mounted once)"]
    Host[BackdropHost<br/>fixed canvas, aria-hidden]
    Picker[ScenePicker<br/>in Header]
    Bridge[SoundBridge]
  end
  subgraph Backdrop[src/backdrop]
    RT[runtime.ts<br/>renderer · ortho camera · loop<br/>night ease · parallax · AVIF/WebP]
    Reg[registry.ts<br/>lazy import]
    M[scenes/mountains.ts]
    Me[scenes/meadow.ts]
    Sp[scenes/space.ts]
  end
  Store[(useBackdropStore<br/>scene · visible)]
  Live[(backdropLive<br/>pan · source)]
  Theme[(useThemeStore)]
  SceneSt[(useSceneStore<br/>reducedMotion · webgl)]
  Hall[HallExperience<br/>open roof, transparent]
  Line[ClotheslineExperience<br/>transparent]
  SM[SoundManager<br/>setScene · setSceneSource]
  Picker -->|setScene| Store
  Store --> Host
  Theme -->|setNight 0/1| Host
  SceneSt --> Host
  Host --> RT
  Host --> Reg --> M & Me & Sp
  RT -->|update frame| M & Me & Sp
  Hall -->|yaw / 2π| Live
  Hall & Line -->|setVisible| Store
  Live -->|getPan| RT
  RT -->|onFrame: audioSource| Live
  Live -->|≤ 10 Hz| Bridge -->|setSceneSource| SM
  Store -->|scene, visible| Bridge -->|setScene| SM
```

Per frame: `getPan()` reads `backdropLive.pan` → `step()` eases night, damps parallax → `instance.update(frame)` →
`onFrame` (the host writes `backdropLive.source = instance.audioSource?.(frame)` at ≤ 10 Hz) → `renderer.render`.

### Files

| Path | Owner | Responsibility |
|---|---|---|
| `src/backdrop/contracts.ts` | integrator | scene ids, labels, storage key, `BackdropFrame`, `BackdropContext`, `AudioSourceHint`, module/instance interfaces |
| `src/backdrop/runtime.ts` | integrator | renderer (dpr ≤ 1.5), loop, night ease, parallax damping, texture loading, pause, reduced-motion static mode, scene swap via staging scene |
| `src/backdrop/registry.ts` | integrator | `loadSceneModule(id)`: one lazy chunk per scene |
| `src/backdrop/harness.ts`, `scripts/backdrop-harness.mjs` | integrator | visual QA without Next (esbuild bundle + Playwright screenshots + fps) |
| `src/backdrop/BackdropHost.tsx` | integrator | canvas, store/theme/motion wiring, visibility, CSS gradient fallback |
| `src/components/site/ScenePicker.tsx` | integrator | header menu (`menuitemradio`) |
| `src/stores/backdrop.ts` | integrator | `useBackdropStore`, `backdropLive`, `sceneBootScript` |
| `src/backdrop/scenes/<id>.ts`, `src/backdrop/scenes/<id>/**` | scene agent | scene module, shaders, pure math (+ tests) |
| `scripts/backdrops/<id>.ts`, `public/backdrops/<id>/**` | scene agent | art generator and its output |
| `src/sound/scenes/**` | sound agent | soundscapes, one-shot scheduler, proximity mix (+ tests) |

### Contracts summary

| Contract | Key members |
|---|---|
| `contracts.ts` | `BackdropSceneId`, `BACKDROP_SCENES`, `DEFAULT_SCENE = 'mountains'`, `SCENE_STORAGE_KEY = 'hg:scene'`, `SCENE_LABELS`, `isSceneId` |
| `BackdropFrame` | `time` (frozen under reduced motion), `dt ≤ 1/20`, `night` 0..1, `pointer` / `parallax` (−1..1), `pan` (turns), `width`, `height`, `aspect`, `reducedMotion` |
| `BackdropContext` | `renderer`, staging `scene`, `camera` (x ∈ [−aspect/2, aspect/2], y ∈ [−0.5, 0.5]), `loadTexture(urlWithoutExt)` |
| `BackdropSceneModule` / `Instance` | `create(ctx)`; `update(frame)`, `resize(w, h, aspect)`, optional `audioSource(frame)`, `dispose()` |
| `AudioSourceHint` | `pan` (−1..1, beyond = off-screen), `proximity` 0..1 |
| `BackdropRuntime` | `setScene`, `setNight`, `setReducedMotion`, `setPointer`, `pause`, `resume`, `renderOnce`, `frame`, `dispose`; `NIGHT_EASE_S = 2.5` |
| `stores/backdrop.ts` | `useBackdropStore { scene, setScene, hydrate, visible, setVisible }`, `backdropLive { pan, source }`, `sceneBootScript` |
| `SoundManager` (additive) | `resumeFromGesture(theme)`, `preference`, `contextState`, `debug()`, `SOUND_PREF_KEY = 'hg:sound'`; to add: `setScene(id \| null)`, `setSceneSource(hint \| null)` |

### Panorama, pan and features

- One panorama turn is `T = 8` world units (viewport heights). Under a pure camera rotation there is no motion parallax,
  so every layer scrolls at the same screen speed and stays locked to the hall walls. With the hall's 50° vertical FOV
  one turn spans `2π·aspect / hFOV(aspect)` ≈ 7.5–9 units for aspects 1.3–2.4, so `T = 8` stays within ~7 % of the walls.
- Layer `i` tiles every `T / k_i` units, `k_i` a whole number of tiles per turn (its `depthFactor` for pan). The UV offset
  is `u_i = fract(k_i·pan + a_i·parallax.x)`, so `u_i(pan) = u_i(pan + 1)` and the wrap is seamless. Pick `k_i` so the tile
  width stays within ±10 % of the texture's natural width (2560×1024 at height 1 → 2.5 units → `k = 3`, tile 2.67).
- Mouse parallax amplitude `a_i` grows with nearness: sky ≈ 0.003·aspect, far 0.006, mid 0.012, near 0.025 (fraction of
  viewport width), vertical = half.
- A feature (waterfall, flock home, planet) is a separate quad at panorama phase `φ_f`, never part of a tiled layer:
  `x_f = wrapSigned(φ_f − pan)·T`, `wrapSigned(v) = v − round(v)` ∈ [−0.5, 0.5). It exists once per turn. `φ_f` is chosen
  so the feature is in view at `pan = 0` (clothesline, harness default).
- `audioSource`: `pan = x_f / (aspect/2)`, `proximity = smoothstep(0, 1, 1 − |x_f| / (aspect/2 + w_f/2))`, clamped to [0, 1].
- The hall writes `backdropLive.pan = wrap(yaw) / 2π` with the sign that moves the landscape with the walls. Under
  reduced motion the runtime loop is stopped, so the host calls `renderOnce()` whenever `pan` changes.

### Day, night and the wall tint

- `frame.night` eases with `easeInOut` over 2.5 s. Each layer shader grades its day texel:
  `night(c) = lift(desat(c, 0.55) · moonTint, shadowBlue)` and outputs `mix(c, night(c), frame.night)`; ridge
  rims (alpha-edge band) pick up a cool moon rim at night instead of the warm sun rim.
- The sky crossfades the day sky texture to a night sky (texture or shader: gradient, hashed twinkling stars, moon disc
  with glow). Fireflies (points, additive) and 2–4 ghost sprites (one instanced quad mesh, ghost drawn once to a canvas
  texture after the `haunted-mode` design) fade in with `smoothstep(0.5, 1, night)`.
- Tint: `tokens.css` defines `--scene-tint` per `[data-scene='…']` × `[data-theme='…']` and
  `--hall-wall-tinted: color-mix(in oklch, var(--hall-wall) 85%, var(--scene-tint))`, with a plain `--hall-wall`
  declaration first as fallback. `sceneColors()` reads the resolved colour; the hall keeps its baked shading textures
  neutral and multiplies by a `uTint` uniform that it lerps over 900 ms (200 ms reduced motion), so no texture is
  rebuilt during the transition.

### Art pipeline

```mermaid
flowchart LR
  Seed[seeded PRNG<br/>mulberry32] --> Ridge[ridge lines<br/>Σ sines with whole cycles per tile<br/>+ periodic value noise]
  Ridge --> SVG[SVG per layer<br/>multi-stop gradients · rim stroke<br/>feTurbulence + feDisplacementMap edges<br/>soft grain · feGaussianBlur haze]
  SVG --> Wrap[render 3 tiles wide<br/>crop the middle tile]
  Wrap --> Sharp[sharp]
  Sharp --> AVIF[.avif q55 effort 4]
  Sharp --> WebP[.webp q80]
  AVIF & WebP --> Out["public/backdrops/‹scene›/"]
```

- `scripts/backdrops/<scene>.ts` exports `generate(outDir)`; `npm run seed:backdrops` (to be added: `tsx
  scripts/backdrops/index.ts`) runs all three. Output is deterministic for a fixed seed.
- Seamless tiles: ridge functions are periodic over the tile width; SVG filters run on a 3-tile-wide canvas and the
  middle tile is cropped, so filter edges wrap too.
- Atmospheric perspective: layer colour = `mix(base, haze, depth^1.2)`, farther layers lighter, bluer, lower contrast.
- Sprites (sheep frames, birds) are generated into one small atlas per scene by the same script.
- Only the sky may have a separate night asset; land layers are graded in the shader.

### Shaders per scene

All scenes share these techniques (each scene keeps its own copy, duplication is fine):
- **Layer material**: unlit, transparent, samples the tile with `RepeatWrapping` at `u_i`, applies the night grade.
- **Tiling noise**: a 256×256 tiling value-noise `DataTexture` built once at `create()`; fbm = 3–5 taps of it. Texture
  noise is periodic by construction (seamless pan) and cheaper on iGPUs than ALU noise.

| Scene | Quads / draw calls | Shader work |
|---|---|---|
| Mountains | sky + night sky (1), 4 land layers (4), waterfall (1), mist plume (1), mist bands (1), birds (1, instanced), fireflies (1, points), ghosts (1, instanced) = 11 | **Waterfall**: noise stretched 1:12 vertically and scrolled down fast in v, width profile mask, brighter streak cores, foam at the base by thresholded noise; moon sheen at night. **Mist**: 3-octave fbm rising and drifting, soft alpha, depth-tinted. **Bands**: two horizontal fbm bands between layers, slow drift. |
| Meadow | sky with clouds (1), hills (1), meadow (1), near grass (1), sheep (1, instanced atlas), fireflies (1), ghosts (1) = 7 | **Grass wind**: UV displacement in x ∝ (1 − v)² · gust(x − t·speed), gust = 2-octave noise travelling across; highlight shimmer on bent tips. **Clouds**: slow u drift on the sky. **Sheep**: atlas frame per instance (walk 4, graze 2, idle 1, run 4), flip by heading, soft contact shadow baked in the sprite. |
| Open space | nebula + stars (1), planet (1), ring (1, optional), shooting star (1), ghosts (1) = 4–5 | **Nebula**: 4-octave fbm with one domain-warp step, two-hue palette mixed by night (pastel day, deep night), dust lanes by subtracting a second fbm. **Stars**: 3 hashed-cell layers, each with its own parallax, twinkle by time, cells periodic per turn. **Planet**: disc UV → sphere normal, Lambert with a soft terminator, atmosphere rim, surface bands from noise. |

Sheep behaviour is a pure module `src/backdrop/scenes/meadow/flock.ts`: `stepFlock(state, pointerWorld, dt, rand)`
updates position, velocity and state (`graze`, `walk`, `idle`, `flee`) with preallocated arrays. Flee: within radius
`r ≈ 0.18` units the sheep runs along `normalize(sheep − pointer)` at ≈ 6× walking speed, then decays back to `walk`
after the pointer leaves `1.5·r`; positions clamp to the ground band, velocity is reflected at its edges. Pointer world
position = `(pointer.x·aspect/2 + parallax shift, pointer.y/2)` mapped into the meadow layer's space.

### Scene sound graph

Each scene is a soundscape object (`src/sound/scenes/<id>.ts`) built after opt-in inside the existing engine. Shared
pieces: a scene gain per soundscape (crossfade 2.5 s on scene change), one shared `Tone.Reverb` send into the ambient bus,
the proximity mapping in a pure `mix.ts` (`gainDb = −24 + 24·p`, `cutoff = 400·20^p` Hz → 400 Hz … 8 kHz), and a pure
scheduler `nextOneShotDelay(rand) = 8 + 22·rand()` seconds.

```mermaid
flowchart LR
  subgraph Mountains
    MW[brown noise → LP 500 Hz<br/>slow LFO: valley wind] --> MB[bed]
    MR[pink noise → BP 900 Hz: river] --> MB
    MF[pink+white noise → BP 300–2k Hz<br/>slow AM: waterfall] --> MLP[low-pass ← proximity] --> MP[StereoPanner ← pan] --> MFG[gain ← proximity]
    MO[one-shots: FM bird chirps, pebble clicks<br/>night: owl hoot] --> MOP[random pan]
    MB & MFG & MOP --> MS[scene gain]
  end
  MS --> AMB[ambient bus]
  MS -. send 0.35 .-> REV[shared reverb] --> AMB
  AMB --> MASTER[master] --> LIM[limiter −1 dB] --> OUT((out))
```

```mermaid
flowchart LR
  subgraph Meadow
    GB[pink noise → BP 2–6 kHz<br/>gust LFO: grass] --> B[bed]
    IN[AM sine cluster: insects<br/>night: pulsed 4.5 kHz crickets] --> B
    BELL[FM bells, sparse strikes 1–4 s: sheep bells] --> LP[low-pass ← proximity] --> P[StereoPanner ← flock pan] --> G[gain ← proximity]
    OS[one-shots: formant bleat, lark trill<br/>night: owl] --> OP[random pan]
    B & G & OP --> S[scene gain]
  end
  S --> AMB[ambient bus]
  S -. send 0.2 .-> REV[shared reverb] --> AMB
```

```mermaid
flowchart LR
  subgraph Space
    PAD[slow detuned pad, filter sweep] --> B[bed]
    HUM[sines 55 + 82 Hz + harmonic: planet hum] --> LP[low-pass ← proximity] --> P[StereoPanner ← planet pan] --> G[gain ← proximity]
    OS[one-shots: band-passed square blips, FM glass chimes<br/>night: transposed down, sparser] --> OP[random pan]
    B & G & OP --> S[scene gain]
  end
  S --> AMB[ambient bus]
  S -. send 0.6 .-> REV[shared reverb] --> AMB
```

`SoundBridge` subscribes to `useBackdropStore` (`scene`, `visible` → `sound.setScene(visible ? scene : null)`) and polls
`backdropLive.source` at 10 Hz (`sound.setSceneSource`). Both are no-ops before `enable()` and while muted, like every
other call. The engine builds a soundscape lazily on first `setScene` and disposes it after its fade-out.

## Sound bug: root cause and fix

**Symptom.** A visitor chose `ENTER WITH SOUND`, reloaded the page (or came back in the same tab session) and heard
nothing, although the mute toggle did not show muted. Separately, the beds were hard to hear on laptop speakers.

**Root cause.**
1. `hg:entered` in `sessionStorage` skips the gate after a reload (immersive-scene 2.5). The new page has a fresh
   `SoundManager` with `enabled = false`, and the gate's click handler, the only place that called `enable()`, never
   runs. Browsers only start an `AudioContext` inside a gesture, and no gesture ever re-enabled audio, although the
   visitor had chosen sound. Nothing recorded that choice across loads.
2. A context the OS or browser suspends (device switch, Bluetooth, long background tab, iOS interruption) stayed
   suspended; nothing resumed it.
3. The module-level `new SoundManager()` could be instantiated twice (hot module reload, duplicated chunk), giving two
   engines with two contexts, one of them holding the audio device.
4. The probe measured the beds at about −43 dBFS output.

**Fix** (in `src/sound/`, amends immersive-scene 2.5 for visitors who opted in):
1. The gate answer is persisted as `hg:sound` (`'on'` on successful `enable()`, `'off'` on `disable()`).
   `SoundBridge` listens to `pointerdown`, `keydown` and `touchend` (capture, passive) and calls
   `sound.resumeFromGesture(theme)`: when disabled and the preference is `'on'`, it calls `enable(theme)` inside that
   gesture; when enabled and the context is not running, it resumes it. Visitors who chose silence or never answered
   are never enabled.
2. `setPaused(false)` on `visibilitychange` resumes a non-running context; `engine.resume()` restarts the Transport if
   it stalled; `statechange` notifies subscribers (overlay, mute icon).
3. The singleton is cached on `globalThis.__hauntedGallerySound`.
4. `enable()` shares one in-flight promise, times out `Tone.start()` after 4 s, warns once and allows a retry.
5. Bus gains raised: music ×2.2 (+6.8 dB), ambient ×2.5 (+8.0 dB), so the beds should land near −36 dBFS; the −1 dB
   limiter guards one-shot peaks. This level is computed from the gains; confirm it with the probe.
6. Tooling: `SoundDebugOverlay` (`?sounddebug=1`) and `scripts/probe-sound.mjs`.

```mermaid
sequenceDiagram
  participant V as Visitor
  participant G as EntryGate
  participant B as SoundBridge
  participant S as SoundManager (globalThis)
  participant A as AudioContext
  V->>G: ENTER WITH SOUND (first visit)
  G->>S: enable(theme)
  S->>A: import tone, Tone.start()
  S->>S: hg:sound = 'on'
  Note over V,A: reload, hg:entered skips the gate, no context exists
  V->>B: first pointerdown / keydown
  B->>S: resumeFromGesture(theme)
  S->>A: enable(theme) inside the gesture
  Note over S,A: later the OS suspends the context
  V->>B: tab visible / next gesture
  B->>S: setPaused(false) / resumeFromGesture
  S->>A: resume(), restart Transport
```

## Key decisions

| Decision | Rationale |
|---|---|
| Procedural art (seeded SVG → sharp) instead of hand-painted assets or AI images | Deterministic and reproducible from code, no licensing or provenance questions, small files (AVIF), easy to retune palettes per scene and theme, fits a 4-hour build. |
| Generated sprites instead of Rive animations | A `.riv` file needs the Rive editor (no code-only authoring) and adds a runtime dependency and WASM download; sheep and birds need only a few atlas frames plus behaviour in a pure, testable module. |
| Synthesized scene sound instead of CC0 samples | Zero licensing and attribution risk, no download weight before or after opt-in, parameters (proximity, night, wind) drive the synthesis directly; consistent with the existing all-synth engine. |
| One shared backdrop canvas in the layout instead of one per page | The scene, its textures and its GL context survive client navigation, so hall → series keeps the same landscape without reloading textures; a single place for night, parallax, pause and fallback. Cost: a second WebGL context next to the page's R3F canvas, acceptable with dpr ≤ 1.5 and ≤ 12 draw calls. |
| Transparent hall canvas with an open roof | The landscape is visible above the walls without rendering it inside the R3F scene; the hall stays unchanged except for the ceiling, clear alpha and fog; one draw call fewer. |
| Framework-free runtime (no R3F) for the backdrop | Small, testable, usable by the esbuild harness without Next; a frame loop that can stop completely in reduced motion. |
| Fixed turn width `T = 8` and whole tiles per turn | Seamless wrap by construction and the landscape stays locked to the walls within ~7 %; simple property to test. |
| Texture-based tiling noise in shaders | Periodic (no seams while panning) and fewer ALU ops on iGPUs. |
| Night by grading, not separate land assets | Halves texture download, guarantees day and night match, and allows a continuous 2.5 s blend. |
| AVIF with WebP fallback | AVIF is ~30–50 % smaller for flat painted art; WebP covers browsers without AVIF decode. |

Dependencies: none new. `sharp`, `tsx`, `@playwright/test`, `three` and `tone` are already declared. The harness
imports `esbuild`, which is installed transitively (by `tsx` and `vite`); if it is declared directly, it is a
devDependency for `scripts/backdrop-harness.mjs` only.

## Error handling

- No WebGL, context creation failure, or context lost for > 2 s → `BackdropHost` swaps the canvas for a CSS gradient
  (`--scene-sky-top`, `--scene-sky-bottom` per scene and theme in `tokens.css`).
- `setScene` rejects (chunk or texture failure) → the runtime warns, keeps no instance; the host shows the gradient.
- A texture missing in AVIF → the runtime retries the WebP URL.
- Invalid `hg:scene` / `?scene=` → default scene, nothing thrown.
- Sound: soundscape build failure → warned once, the rest of the engine keeps playing.

## Testing strategy

Property-based (fast-check), next to the pure modules:
- **Pan wrap is seamless:** for any `pan ∈ [0, 1)`, integer `k ∈ [1, 8]` and `parallax ∈ [−1, 1]`, the layer offset at
  `pan` and `pan + 1` is equal mod 1 (ε = 1e-9); for small `Δ` the circular difference is ≤ `k·|Δ| + ε`.
  `featureX(pan) = featureX(pan + 1)` and exactly one copy lies in [−T/2, T/2).
- **Proximity in [0, 1]:** for any pan, phase and aspect ∈ [0.5, 2.6], `proximity ∈ [0, 1]`, it is 0 when the feature is
  fully off-screen, and it does not increase as `|x_f|` grows.
- **Sheep stay in bounds and flee away from the cursor:** for any flock inside the ground band, any pointer sequence and
  `dt ≤ 1/20` over 600 steps, every sheep stays in the band; for a sheep within the flee radius, its distance to the
  pointer after a step is ≥ before, unless it is on a band edge.
- **One-shot delay in [8, 30] s:** `nextOneShotDelay(rand)` ∈ [8, 30] for any `rand ∈ [0, 1)`; with fake timers, gaps
  between one-shots are in [8, 30] s and none fire while muted or paused.
- **Mix mapping:** gain and cutoff are monotonic in proximity and stay in [−24, 0] dB and [400, 8000] Hz.

Unit (vitest): `useBackdropStore.hydrate` precedence (`?scene` > `hg:scene` > default) and no write for `?scene`;
`sceneBootScript` sets `data-scene` in jsdom; picker keyboard and `aria-checked`; `SoundManager` restore on gesture,
no enable for `'off'` / absent preference, singleton reuse across `vi.resetModules()`; scene crossfade with `fakeTone`.

Visual QA harness: `node scripts/backdrop-harness.mjs <scene> --shots day,night,day-left,day-right,pan-quarter,pan-half,night-later,reduced`
for every scene. Inspect each PNG: complete still picture in `reduced`, no seam in `pan-*`, visible parallax between
`day-left` and `day-right`, the waterfall in view at `day`, night grading plus moon and stars in `night`. fps ≥ 20.

Sound probe: `node scripts/probe-sound.mjs http://localhost:3000` against a running build. Expected: `contexts=1`
throughout a page load; audible levels after the gate, on navigation and after theme changes; silence while hidden;
silence after reload before any gesture; audible again after the first click.

E2E (`e2e/backdrop.spec.ts`): picker writes `hg:scene` and `data-scene`; `?scene=space` applies without persisting;
`data-scene` is set before hydration; no backdrop under `/admin`; with WebGL disabled the gradient fallback shows.

## Performance budget

| Item | Budget |
|---|---|
| Frame rate, hall + backdrop, laptop iGPU, 1440×900 | 60 fps (backdrop ≤ ~4 ms GPU) |
| Backdrop device pixel ratio | ≤ 1.5 |
| Draw calls per scene | ≤ 12 |
| Texture download per scene (served format) | ≤ 6 MB |
| Layer texture size | ≤ 2560×1024; sky ≤ 1024×512 |
| GPU texture memory per scene | ≤ ~85 MB (6 × 2560×1024 RGBA + mips) |
| Full-screen noise | 3–5 octaves, never > 8 |
| Allocations in `update()` / `onFrame` | 0 |
| Loop while hidden / no backdrop visible / reduced motion idle | stopped |
| Audio source updates | ≤ 10 Hz |
| Scene sound | 1 bed (≤ 3 sources), 1 positional source, one-shot polyphony ≤ 2, 1 shared reverb |
| Harness fps (SwiftShader) | ≥ 20 per shot |
| Initial JS | scene modules and textures lazy; only the selected scene loads |
