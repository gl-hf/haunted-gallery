# Brief: scene backdrops (read fully before coding)

Project: Haunted Gallery, `d:\projects\art_space` (Windows, PowerShell). Hackathon deadline **today 14:00 PT** (~4 h).
Read first: `docs/AGENT_BRIEF.md` (ground rules still apply), `.kiro/steering/tech.md`, `design-system.md`,
`three-performance.md`, `haunted-mode.md`, and the contracts below.

## Feature

Visitors pick a scene for the gallery's backdrop: **Mountains with a big waterfall** (priority, must be the best),
**Meadow with sheep**, **Open space**. The backdrop is one full-viewport WebGL canvas behind every immersive page: it
shows above the open-roof 3D hall (the hall pans the landscape with its yaw) and behind the clothesline.

- Style: warm, hand-painted flat graphics, references **Alto's Odyssey, Firewatch, Ghibli backgrounds**: layered
  silhouettes with atmospheric perspective (each farther layer lighter/bluer/hazier), big soft gradient skies, sun glow,
  rim light, subtle paper/grain texture, a few crisp details (pines, rocks, birds). No photos, no video, no copied art.
- Light theme = **day**, haunted (Kiroween) theme = **night of the same scene**: colour grading + a separate night sky,
  moon, stars, fireflies, faint drifting Kiro ghosts (original ghost: white rounded body, wavy hem, two oval eyes, faint
  `--accent`-like purple glow; never the Kiro logo). `frame.night` eases 0..1 over 2.5 s; blend continuously.
- Parallax from the mouse (`frame.parallax`, −1..1 smoothed): nearer layers move more (max ~2–3 % of width for the
  nearest layer, ~0.3 % for the sky). `frame.pan` (turns, 0..1 wraps) scrolls the panorama horizontally (hall yaw): the
  scene must **tile seamlessly horizontally** (layer textures wrap; feature objects like the waterfall exist once per
  panorama turn, so in the hall you meet the waterfall in one place as you walk round).
- Reduced motion (`frame.reducedMotion`): `frame.time` is frozen and parallax is 0 → the scene must look complete as a
  still picture. The runtime then stops rendering.
- Performance: **60 fps on an average laptop iGPU at 1440×900, dpr ≤ 1.5**. Budget per scene: ≤ 12 draw calls,
  textures ≤ ~6 MB total download (AVIF primary, WebP fallback), layer textures ≤ 2560×1024 (sky can be smaller),
  shaders cheap (no loops > 8 octaves of noise per fragment over full screen; prefer 3–5 octaves). No allocations in
  `update()`. Dispose everything in `dispose()`.

## Contracts (exist; read them)

- `src/backdrop/contracts.ts` — `BackdropSceneModule`, `BackdropSceneInstance`, `BackdropFrame`, `BackdropContext`,
  `AudioSourceHint`, scene ids, labels, storage key.
- `src/backdrop/runtime.ts` — renderer, orthographic camera (visible area x ∈ [−aspect/2, aspect/2], y ∈ [−0.5, 0.5]),
  loop, `ctx.loadTexture('/backdrops/<scene>/<name>')` picks `.avif` or `.webp` (pass URL **without** extension).
  `ctx.scene` is a staging Scene: add your objects there (the runtime moves them into the live scene).
- `src/backdrop/registry.ts` — lazy import of `src/backdrop/scenes/<id>.ts` exporting `<id>Scene`.
- `src/stores/backdrop.ts` — `useBackdropStore` (scene choice), `backdropLive` (pan, audio source).

## Visual QA harness (use it, iterate until it looks great)

```
node scripts/backdrop-harness.mjs <scene> --shots day,night,day-left,day-right,pan-half,night-later,reduced
```
Bundles your scene with esbuild (no Next), screenshots to `test-results/backdrops/<scene>-<shot>.png`, prints fps
(SwiftShader software GL: fps there is a pessimistic lower bound, a real iGPU is ~5–10× faster; still keep it ≥ 20 there)
and errors. Look at the PNGs with your image tool after every significant change. Ports are per scene (4101/4102/4103),
so scene agents can run it in parallel. Do NOT run next dev/build/start or Playwright e2e.

## Art pipeline

Generate layers procedurally (deterministic seeded PRNG) as SVG → `sharp` → AVIF (quality ~55, effort 4) + WebP
(quality ~80) into `public/backdrops/<scene>/`. Your generator is `scripts/backdrops/<scene>.ts` exporting
`async function generate(outDir: string): Promise<void>`; run it with `npx tsx -e "import('./scripts/backdrops/<scene>.ts').then(m=>m.generate('public/backdrops/<scene>'))"`
(the integrator adds `npm run seed:backdrops`). Commit nothing; just leave the files in the workspace. SVG tips for the
painted look: multi-stop gradients, `feTurbulence` + `feDisplacementMap` for organic edges, `feTurbulence` grain blended
softly, hand-made ridge lines from summed sines + seeded noise, highlight strokes on ridges (rim light), soft
`feGaussianBlur` haze bands between layers. Use alpha (transparent above each ridge) so layers stack.

## Ownership (disjoint files)

| Agent | Owns |
|---|---|
| mountains | `src/backdrop/scenes/mountains.ts`, `src/backdrop/scenes/mountains/**`, `scripts/backdrops/mountains.ts`, `public/backdrops/mountains/**` |
| meadow | `src/backdrop/scenes/meadow.ts`, `src/backdrop/scenes/meadow/**`, `scripts/backdrops/meadow.ts`, `public/backdrops/meadow/**` |
| space | `src/backdrop/scenes/space.ts`, `src/backdrop/scenes/space/**`, `scripts/backdrops/space.ts`, `public/backdrops/space/**` |
| sound | `src/sound/**` (scene soundscapes) |
| docs | `.kiro/specs/scene-backdrops/**`, `.kiro/steering/backdrops.md` |
| integrator (main) | everything else: host component, picker, tokens/tint, hall/clothesline integration, runtime/contracts |

Shared helpers you need (noise GLSL, layer quad factory) go inside your own folder; duplication between scenes is fine.
If you need a contract change, make it minimal and additive and report it.

## Final reply

Files created, harness results (fps per shot, which PNGs you inspected), test results, open issues, anything the
integrator must wire (e.g. extra fields you read from `BackdropFrame`).
