# Design — immersive-scene

## Overview

Each 3D page owns its own R3F `<Canvas>` (through `SceneCanvas`), loaded lazily on the client and wrapped in
`WebGLBoundary` with a 2D `ArtworkGrid` fallback. A single `EntryGate` in the site layout runs the preloader and the
sound opt-in. Camera moves happen inside scenes (walk, look closer, reveal push); page changes crossfade. Sound is a
lazily imported Tone.js engine behind the `SoundApi` contract. All motion math is pure TypeScript with property tests.

## Architecture

### Modules

```mermaid
flowchart LR
  subgraph Layout["(site)/layout.tsx (mounted once)"]
    Gate[EntryGate<br/>preloader + sound gate]
    Bridge[SoundBridge]
    Overlay[HauntedOverlay]
  end
  subgraph Page["page.tsx (server)"]
    Dyn[next/dynamic ssr:false]
  end
  subgraph Shell[src/scene/shell]
    WB[WebGLBoundary] --> SC[SceneCanvas<br/>dpr 1–1.5, frameloop control]
    Detect[detectWebGL] --> WB
    Colors[sceneColors]
  end
  subgraph Reveal[src/scene/reveal]
    RM[RevealMaterial] --- TL[useRevealTimeline]
    Lat[Lattice instanced]
    RI[RevealImage DOM]
  end
  Hall[hall/HallExperience + layout.ts]
  Line[clothesline/ClotheslineExperience + physics.ts]
  Store[(useSceneStore)]
  Theme[(useThemeStore)]
  Sound[sound singleton<br/>src/sound/index.ts]
  Engine[engine.ts + patches/*<br/>imports tone]
  Dyn --> WB
  WB -->|fallback| Grid[ArtworkGrid]
  SC --> Hall & Line
  Hall & Line --> RM & Lat & Colors
  Hall & Line --> HS[HauntedScene]
  Gate --> Store
  Gate -->|enable on click| Sound
  Sound -. dynamic import .-> Engine
  Bridge --> Sound
  Theme --> Bridge
  Store --> Bridge
  Hall & Line --> Store
  Hall & Line -->|play / setLayer| Sound
```

Files (per `.kiro/steering/structure.md`):

| Path | Responsibility |
|---|---|
| `src/scene/shell/EntryGate.tsx`, `entry.ts`, `glyphs.ts` | preloader + gate UI; pure entry reducer; `scramble(rand, n)` glyph line |
| `src/scene/shell/SceneCanvas.tsx` | `<Canvas>` with shared settings, visibility pause, `data-canvas="on"` |
| `src/scene/shell/WebGLBoundary.tsx`, `detectWebGL.ts` | detection, error boundary, context-loss handling |
| `src/scene/shell/sceneColors.ts` | reads `--hall-*`, `--rope`, `--clip`, `--reveal-line`, `--lattice` into `THREE.Color`s |
| `src/scene/reveal/RevealMaterial.ts`, `useRevealTimeline.ts`, `timeline.ts` | shader + per-painting progress; pure `revealStages(t)` |
| `src/scene/reveal/Lattice.tsx`, `RevealImage.tsx` | instanced lattice + counting labels; DOM reveal |
| `src/scene/hall/HallExperience.tsx`, `layout.ts` | hall scene + overlay; niche layout, angle math, sector lookup |
| `src/scene/clothesline/ClotheslineExperience.tsx`, `physics.ts` | line scene + overlay; catenary, spring, inertia |
| `src/sound/index.ts`, `engine.ts`, `patches/*.ts`, `SoundBridge.tsx` | `SoundApi` facade; Tone graph; synth patches; store→sound wiring |
| `src/app/(site)/template.tsx` | per-navigation fade-in (crossfade fallback) |

### Entry state machine

```mermaid
stateDiagram-v2
  [*] --> loading
  loading --> gate: assets loaded ∧ ≥600 ms ∧ no hg:entered
  loading --> gate: 8 s timeout ∧ no hg:entered
  loading --> entered: (loaded ∨ timeout) ∧ hg:entered in sessionStorage
  gate --> entered: ENTER WITH SOUND / sound.enable(theme)
  gate --> entered: ENTER IN SILENCE
  entered --> [*]
  note right of entered: writes hg:entered; mute toggle can enable sound later
```

The reducer `entryReducer(state, event)` in `entry.ts` is pure (events: `progress`, `tick`, `withSound`, `silent`) and is
unit-tested; `EntryGate` only maps it to UI and side effects.

### Reveal timeline

`revealStages(t, delay)` returns `{ wire, emissive, solid, lattice, labels }` each in [0, 1]:

| t (s, after delay) | Stage |
|---|---|
| 0.00–0.60 | `wire` 0→1: vertical mask sweeps top→bottom, edges in `--reveal-line` |
| 0.45–0.90 | `emissive` 0→1→0: white fill flash (bloom active) |
| 0.80–1.40 | `solid` 0→1: texture mixes in, seams keep 15% glow |
| 0.00–1.80 | `lattice` 0→1→0, `labels` count `00`→target |

`RevealMaterial` is one `ShaderMaterial` per painting sharing a compiled program: uniforms `uMap`, `uWire`, `uEmissive`,
`uSolid`, `uLineColor`, `uAspect`. Wireframe is derived in the fragment shader from UV grid lines + edge distance (no
extra line geometry). Labels use a canvas-generated digit atlas on instanced quads, so no font file is fetched.

### Hall math (`hall/layout.ts`)

- Slots: works in repository order plus one empty slot between series → `S` slots, spacing `Δ = 2π / S`.
- Radius `R = max(R_min, (w_max + gap) / (2·sin(Δ/2)))` guarantees adjacent niches (half-angle
  `asin((w/2 + gap/2)/R)`) never overlap.
- `advanceAngle(a, delta, k) = wrap(a + delta·k)`, `wrap(x) = ((x mod 2π) + 2π) mod 2π`.
- `sectorAt(angle, layout)` → series index; `stepSeries(angle, dir)` → centre angle of the neighbouring sector.
- Camera yaw follows target with `damp(current, target, λ, dt)` using the shortest signed angular difference.

### Clothesline math (`clothesline/physics.ts`)

- Catenary through anchors `(0, h)` and `(L, h)` with sag `s`, in screen units (y grows downward): solve
  `s = a(cosh(L/2a) − 1)` for `a` by bisection, then `y(x) = h + a(cosh(L/2a) − cosh((x − L/2)/a))`.
  `y(0) = y(L) = h`, `y(L/2) = h + s`.
- Print sway: `θ'' = −k·θ − c·θ' + f(v_line, sway)`, semi-implicit Euler with fixed 1/120 s substeps, `dt` clamped to
  1/20 s, `|θ| ≤ θ_max` (12°).
- Line inertia: `x += v·dt`, `v *= exp(−μ·dt)`, soft clamp past the first/last print.
- `nearestIndex(offset, spacing, n)` drives the counter.

### Sound graph

```mermaid
flowchart LR
  subgraph Engine["engine.ts — Tone.js, created after opt-in"]
    MusicPad[music pad] --> MusicBus[music bus<br/>duck −9 dB]
    Room[room tone] --> AmbBus[ambient bus]
    Wind[wind] --> AmbBus
    Drone[drone] --> AmbBus
    Creak[line-creak] --> AmbBus
    Sfx[one-shot patches] --> SfxBus[sfx bus]
    MusicBus --> Master[master gain<br/>mute / visibility]
    AmbBus --> Master
    SfxBus --> Master --> Out((destination))
  end
```

`index.ts` holds `enabled`/`muted`, listeners and a rate limiter; before `enable()` every call is a no-op. `enable(theme)`
awaits `import('./engine')`, `Tone.start()`, builds the graph, applies `hg:muted`, then `setTheme(theme)`.
`SoundBridge` subscribes to `useThemeStore.theme` (→ `setTheme`), `useSceneStore.focusedArtworkId` (→ `duck`) and
`visibilitychange`.

## Key decisions

| Decision | Rationale |
|---|---|
| Per-page canvases with crossfades instead of one persistent canvas across routes | Simpler ownership (each page mounts/disposes its scene), robust with App Router navigation and SSR, no global scene graph to keep in sync. The "camera move" feel is kept inside scenes (walk, look closer, reveal push) and between pages by starting each scene from its reveal pose behind a crossfade. |
| React Three Fiber 9 + drei 10 + postprocessing 3 | Declarative scenes in React 19, `useProgress` for the preloader, mature helpers; bloom only during reveal. |
| `next/dynamic({ ssr:false })` + `WebGLBoundary` | 3D never blocks first paint; the 2D grid is both the SSR output and the no-WebGL fallback. |
| Custom `RevealMaterial` (UV/edge wireframe in the fragment shader) | One draw call per painting for all reveal stages; no duplicate wireframe geometry. |
| Lattice as one instanced/batched mesh, labels from a digit atlas | One or two draw calls, no font download. |
| Synthesized Tone.js patches, no audio files | Zero licensing risk, nothing to download before opt-in, easy theme variants. |
| Tone imported only inside `enable()` | Guarantees no `AudioContext` before the gate and keeps ~100 KB out of the initial bundle. |
| Pure math modules (`layout.ts`, `physics.ts`, `timeline.ts`, `entry.ts`) | Testable with fast-check without WebGL. |
| View Transitions API with a CSS fade fallback in `template.tsx` | Native crossfade where available; nothing breaks elsewhere. |

No new dependencies: three, R3F, drei, postprocessing, tone and tunnel-rat (optional, for portalling overlay DOM out of
the R3F tree) are already installed.

## Error handling

- WebGL missing / context creation fails → fallback grid, `webgl=false`; `webglcontextlost` → wait 2 s for restore, then fallback.
- Error inside the 3D tree → `WebGLBoundary` error boundary renders the fallback and logs once.
- Texture load error → painting keeps its wireframe stage with a muted fill; the rest of the scene continues.
- `sound.enable()` rejects (autoplay policy, import failure) → `enabled` stays false, the gate still enters, the mute
  toggle shows muted; no retry loop.
- Preloader timeout (8 s) prevents a stuck screen on slow networks.

## Testing strategy

Unit (vitest): `entryReducer` transitions; `scramble` only emits `= - +` and length 10; `sceneColors` reads tokens;
`WebGLBoundary` renders fallback without WebGL and on thrown child; sound facade is a no-op before `enable()` and
never imports `tone` (module mock asserts no import); `duck` targets −9 dB; mute persists `hg:muted`; rate limiter.

Property-based (fast-check):
- **Niche layout non-overlap:** for any 1–80 works in 1–8 series and widths in a valid range, adjacent niche angular
  extents never intersect and all angles are in [0, 2π).
- **Scroll → angle wraps and is monotonic:** `advanceAngle` always returns [0, 2π); for |delta·k| < π the shortest
  signed difference has the sign of `delta` and equals `delta·k` within ε; splitting a delta into parts gives the same angle.
- **Catenary endpoints and sag:** for span L > 0 and 0 < sag < L, `y(0)` and `y(L)` equal the anchor height, `y(L/2)` equals
  `h + sag` within 1e-6·L, the curve is symmetric and never above the anchors.
- **Spring bounded and settles:** for any initial state and bounded force sequence, |θ| ≤ θ_max; with zero force from any
  state, |θ| and |θ'| drop below 1e-3 within 6 s simulated.
- **Inertia:** speed is non-increasing without input; offset stays within the soft bounds.
- **Reveal stages:** each stage value is in [0, 1], `solid` is monotonic in t and equals 1 for t ≥ 1.4 s.

E2E (Playwright + SwiftShader): preloader → gate → `ENTER IN SILENCE` reaches `/` with a canvas; reload in the same
session skips the gate; arrow keys change the hall overlay title; clicking a painting twice opens its artwork page;
series page counter changes after dragging; `--disable-webgl` context shows the 2D grid; emulated
`prefers-reduced-motion` shows no lattice and still navigates.
