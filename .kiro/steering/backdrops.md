---
inclusion: fileMatch
fileMatchPattern: ["src/backdrop/**", "scripts/backdrops/**"]
---

# Scene backdrop rules

Spec: `.kiro/specs/scene-backdrops/` (requirements, design, tasks). Brief: `docs/BACKDROP_BRIEF.md`.
Contracts: #[[file:src/backdrop/contracts.ts]], #[[file:src/backdrop/runtime.ts]], #[[file:src/stores/backdrop.ts]].

## Painted style

- Warm, flat, hand-painted look after Alto's Odyssey, Firewatch and Ghibli backgrounds. Never photos, video, AI images or
  copied art; everything is generated from code with a seeded PRNG (same seed → same files).
- Layered silhouettes with atmospheric perspective: each farther layer lighter, bluer, lower contrast
  (`mix(base, haze, depth^1.2)`). Big soft multi-stop gradient skies, sun glow, a rim-light stroke on ridges, organic
  edges (`feTurbulence` + `feDisplacementMap`), soft grain (4–6 %), blurred haze bands between layers, a few crisp details.
- Palette hints (day → night is grading, see below):

| Scene | Day | Night grade / extras |
|---|---|---|
| Mountains | sky `#8fb8d8` → horizon `#f6d9b0`, sun glow `#ffe6b8`, far range `#a9bdd6`, mid `#6f8fb0`, snow `#f4f1ea`, rock `#8a6f5a`, pines `#24433f`, water `#e8f4f7` / `#9cc6d6`, rim `#ffe2b0` | moon tint `#9fb4e0`, shadows `#141c33`, moon `#f3efe0`, water sheen `#cfe0ff` |
| Meadow | sky `#9fd0e8` → `#fbecc8`, clouds `#ffffff` / `#d9e3ef`, far hills `#b7cfb4`, hills `#9cbf8a`, meadow `#7fae5a` → gold `#c9b75a`, near grass `#4f7f3a`, tree `#3c5a32`, wool `#f5f1e6`, face `#2b2622` | shadows `#1a2a3a`, moon tint `#a9bbdc`, fireflies `#ffe9a0` |
| Open space | pastel nebula `#f3d7e6` / `#c9d4f5` / `#ffe7c7`, planet `#e9a97a` with `#7a9ad9` atmosphere | deep `#070818`, nebula `#3b1d6e` / `#0e5a7a`, stars `#f4f1ff` |

- Ghosts at night: original drawing (white rounded body, wavy hem, two oval eyes, faint purple glow), never the Kiro logo;
  2–4, opacity ≤ 0.35, decorative only, not catchable, not part of `GHOST_COUNT`.
- Hex colours are fine in `scripts/backdrops/**`. In `src/backdrop/**` write shader colours as `vec3` float literals or
  numeric uniforms; a hex string there needs `// token-guard-ignore`.

## Panorama and tiling

- One panorama turn is `T = 8` world units. Every layer tiles horizontally and scrolls by a whole number of tiles per
  turn: `u = fract(k·pan + a·parallax.x)`, `k` integer. All layers share the same pan speed (locked to the hall walls);
  depth shows through mouse parallax only.
- Ridges are periodic over the tile width (sines with whole cycles, noise sampled with wrapped indices). Render SVG 3 tiles
  wide and crop the middle tile so filters wrap too. Shader noise samples a tiling noise texture (`RepeatWrapping`).
- Features (waterfall, flock home, planet) are separate quads placed with `x = wrapSigned(φ − pan)·T`: exactly once per
  turn, in view at `pan = 0`. Never bake a feature into a tiled layer.
- Cover aspects 0.5–2.6 without empty edges (layers scale to height 1, tile in x).

| Layer | Tiles per turn `k` | Parallax x (of viewport width) | Haze |
|---|---|---|---|
| Sky | 3–4 | ≈ 0.3 % | — |
| Far | 3 | ≈ 0.6 % | strong |
| Mid | 3 | ≈ 1.2 % | medium |
| Near / feature cliff | 3 (feature: once) | ≈ 2.5 % | none |

Vertical parallax is at most half the horizontal value.

## Runtime usage

- A scene module is framework-free: no React, R3F, zustand, DOM listeners or its own rAF. It adds objects to `ctx.scene`
  (the staging scene) and reads only `BackdropFrame`.
- Load textures with `ctx.loadTexture('/backdrops/<scene>/<name>')` (no extension; it picks `.avif` or `.webp`). Ship
  both formats for every texture: AVIF quality ~55 effort 4, WebP quality ~80.
- Animate from `frame.time` and `frame.dt` only (never `performance.now()`), so reduced motion freezes everything.
- `audioSource(frame)` returns the feature's `{ pan, proximity }` from the shared math; no allocation (reuse one object).
- Pure math (pan, proximity, flock) lives in plain `.ts` files in the scene folder with fast-check property tests.

## Night

- Night = colour grading of the day layers in the shader, blended by `frame.night` (0..1, eased by the runtime). Only the
  sky may have a separate night asset (or be a shader); land layers never get night copies.
- Night extras (moon, stars, fireflies, ghosts) fade in with `smoothstep(0.5, 1, night)`.

## Reduced motion

- With `frame.reducedMotion` the time is frozen and parallax is 0: the scene must look complete as a still picture
  (water, mist and sheep in a good pose at `time` as given). Check it with the `reduced` harness shot.

## Budgets

- ≤ 12 draw calls per scene (instance repeated sprites; merge bands into one quad).
- ≤ 6 MB texture download per scene; layer textures ≤ 2560×1024, sky ≤ 1024×512.
- Full-screen shaders: 3–5 noise octaves, never more than 8 per fragment.
- No allocations in `update()`: preallocate vectors, colours, arrays and the `AudioSourceHint` object.
- `dispose()` removes every object from the scene and disposes every geometry, material and texture (including
  generated `DataTexture`/`CanvasTexture`).
- Harness fps ≥ 20 per shot on SwiftShader (a real iGPU is ~5–10× faster).

## Visual QA harness

```
node scripts/backdrop-harness.mjs <mountains|meadow|space> --shots day,night,day-left,day-right,pan-quarter,pan-half,night-later,reduced
```

Screenshots land in `test-results/backdrops/<scene>-<shot>.png`; the script prints fps and errors (exit 1 on error).
Ports are per scene (4101 / 4102 / 4103), so scenes can run in parallel. Open the PNGs after every significant change.
Check: no seam in `pan-*`, visible parallax between `day-left` and `day-right`, feature in view at `day`, moon and stars
at `night`, a complete picture in `reduced`. During parallel work do not run `next dev`/`build`/`start` or Playwright e2e.

## Art generator

- `scripts/backdrops/<scene>.ts` exports `async function generate(outDir: string): Promise<void>` and writes to
  `public/backdrops/<scene>/`. Run all with `npm run seed:backdrops`, or one with
  `npx tsx -e "import('./scripts/backdrops/<scene>.ts').then(m=>m.generate('public/backdrops/<scene>'))"`.
- Layers are transparent above their ridge so they stack. Sprites (sheep frames, birds) go into one atlas per scene.

## Storage and flags

| Key / flag | Where | Meaning |
|---|---|---|
| `hg:scene` | localStorage | `'mountains'` / `'meadow'` / `'space'`; invalid values are ignored |
| `?scene=<id>` | URL | per-load override, not persisted |
| `<html data-scene>` | DOM | set before first paint by `sceneBootScript` |
