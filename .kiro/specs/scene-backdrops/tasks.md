# Tasks — scene-backdrops

Order: sound bug → framework (contracts, runtime, harness) → Mountains (first, polished) → integration → scene sound →
Meadow → Space → docs and QA. Scene tasks own disjoint files (see `docs/BACKDROP_BRIEF.md`, Ownership) and can run in
parallel once their dependencies are done.

- [x] 1. Sound bug: investigation
  - `scripts/probe-sound.mjs` (AnalyserNode tap on every destination connection, peak dBFS, context count/state per
    scenario); `src/sound/SoundDebugOverlay.tsx` (`?sounddebug=1`, 5 Hz, lazy meters, `window.__hgSoundDebug()`).
  - Findings: no gesture re-enables sound after a reload that skips the gate; suspended contexts never resumed; a second
    manager possible under HMR; beds at ≈ −43 dBFS.
  - _Requirements: 10.8, 10.9_
  - Depends on: —

- [x] 2. Sound bug: fix
  - `SoundManager`: `hg:sound` preference, `resumeFromGesture(theme)`, resume on visibility, shared in-flight `enable()`
    with 4 s timeout, `onStateChange` notify; `engine.ts`: `resume()` restarts the Transport, bus gains music ×2.2 and
    ambient ×2.5; `index.ts`: `globalThis.__hauntedGallerySound` singleton; `SoundBridge`: capture-phase gesture listeners.
  - Tests: restore on first gesture only for `'on'`, no restart while running, `disable()` writes `'off'`.
  - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7_
  - Depends on: 1

- [x] 3. Backdrop contracts, registry and store
  - `src/backdrop/contracts.ts`, `src/backdrop/registry.ts`, `src/stores/backdrop.ts` (`useBackdropStore`, `backdropLive`,
    `sceneBootScript`), scene stubs `src/backdrop/scenes/{mountains,meadow,space}.ts`.
  - _Requirements: 1.3, 1.4, 1.5, 1.6, 2.4, 4.4, 5.6, 6.4, 12.5_
  - Depends on: —

- [x] 4. Backdrop runtime
  - `src/backdrop/runtime.ts`: renderer (dpr ≤ 1.5), orthographic camera, loop with `dt ≤ 1/20`, night ease 2.5 s, parallax
    damping, AVIF/WebP `loadTexture` with WebP retry, staging-scene swap, pause/resume, reduced-motion static mode, dispose.
  - _Requirements: 1.7, 2.7, 3.3, 7.1, 11.1, 11.2, 12.1, 12.4, 12.6_
  - Depends on: 3

- [x] 5. Visual QA harness
  - `src/backdrop/harness.ts` + `scripts/backdrop-harness.mjs` (esbuild bundle, local server per scene port, Playwright
    shots `day`, `night`, `day-left`, `day-right`, `night-later`, `pan-quarter`, `pan-half`, `reduced`, fps, errors).
  - _Requirements: 12.7_
  - Depends on: 4

- [ ] 6. Mountains art generator
  - `scripts/backdrops/mountains.ts` `generate(outDir)`: seeded sky, far range, mid range with snow caps, cliff, near pines
    and rocks; periodic ridges, rim light, grain, haze; 3-tile render + crop; AVIF q55 + WebP q80 into
    `public/backdrops/mountains/`; ≤ 6 MB total.
  - _Requirements: 3.1, 3.2, 3.3, 3.5, 4.1, 12.2_
  - Depends on: 4

- [ ] 7. Mountains scene: layers, waterfall, mist, birds
  - `src/backdrop/scenes/mountains.ts` + `mountains/**`: layer material with whole tiles per turn and parallax amplitudes,
    tiling-noise texture, waterfall shader (streaks, foam), mist plume and bands, birds, `audioSource()`.
  - Pure `mountains/pan.ts` (`layerOffset`, `featureX`, `proximity`) + property tests (pan wrap seamless, proximity in [0, 1]).
  - Harness: all shots, fps ≥ 20; inspect PNGs.
  - _Requirements: 2.5, 3.4, 3.5, 3.6, 4.2, 4.3, 4.4, 11.1, 12.2, 12.3, 12.6, 12.7_
  - Depends on: 5, 6

- [ ] 8. Mountains night
  - Night grade in the layer shader, night sky with moon and stars, moon sheen on water and mist, fireflies, 2–4 drifting
    ghosts; continuous blend with `frame.night`.
  - Harness: `night`, `night-later`; inspect PNGs.
  - _Requirements: 4.5, 7.1, 7.3, 7.4, 11.6_
  - Depends on: 7

- [ ] 9. `npm run seed:backdrops`
  - `scripts/backdrops/index.ts` running every scene's `generate()`; `package.json` script.
  - _Requirements: 3.3_
  - Depends on: 6

- [ ] 10. BackdropHost
  - `src/backdrop/BackdropHost.tsx` in `(site)/layout.tsx` via `next/dynamic({ ssr: false })`: fixed canvas behind content,
    scene from `useBackdropStore`, theme → `setNight` (start at 1 when loading haunted), reduced motion, pointer, pause when
    hidden or `visible` is false, `renderOnce()` on pan change under reduced motion, `backdropLive.source` at ≤ 10 Hz,
    preloader counting, CSS gradient fallback (no WebGL, context lost > 2 s, scene load failure); not under `/admin`.
  - _Requirements: 1.7, 1.8, 2.1, 2.2, 2.7, 2.8, 7.1, 7.2, 11.2, 11.3, 11.4, 11.5, 11.6, 12.4_
  - Depends on: 4

- [ ] 11. Scene picker and boot script
  - `src/components/site/ScenePicker.tsx` in the Header (`menuitemradio`, keyboard, `ui-long`); `sceneBootScript` appended
    to the root layout's theme boot script; `hydrate()` on mount.
  - Tests: keyboard + `aria-checked`, `hydrate` precedence, `?scene` not persisted, boot script sets `data-scene`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.8_
  - Depends on: 3

- [ ] 12. Scene tint tokens and wall transition
  - `tokens.css`: `--scene-tint` per scene × theme, `--hall-wall-tinted` with untinted fallback, `--scene-sky-top` /
    `--scene-sky-bottom` gradient tokens; `sceneColors()` reads the tinted wall; hall lerps a `uTint` uniform over 900 ms
    (200 ms reduced motion).
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 11.4_
  - Depends on: 3

- [ ] 13. Hall and clothesline integration
  - Hall: no ceiling, transparent clear, no fog over the sky, upper quarter of the viewport shows the backdrop, writes
    `backdropLive.pan` per frame, `setVisible`. Clothesline: transparent canvas, `pan = 0`, `setVisible`. LIST view and
    2D fallback hide the backdrop.
  - _Requirements: 2.2, 2.3, 2.4, 2.6_
  - Depends on: 10

- [ ] 14. Scene sound framework
  - `SoundManager.setScene(id | null)` and `setSceneSource(hint | null)` (additive), `src/sound/scenes/`: shared reverb send,
    per-scene gain with 2.5 s crossfade and disposal, `mix.ts` proximity mapping, `scheduler.ts` one-shots (8–30 s, day/night
    pools, silent while muted/paused/hidden), day/night voicing crossfade; `SoundBridge` wiring from `useBackdropStore` and
    `backdropLive.source` at 10 Hz.
  - Property tests: one-shot delay in [8, 30] s, mix mapping monotonic and bounded.
  - _Requirements: 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9_
  - Depends on: 2, 10

- [ ] 15. Mountains soundscape
  - `src/sound/scenes/mountains.ts`: valley wind + river bed, positional waterfall, bird / pebble / owl one-shots.
  - Probe: bed audible, waterfall louder and brighter when centred in the hall.
  - _Requirements: 9.1, 9.2, 9.9_
  - Depends on: 7, 14

- [ ] 16. Meadow art and scene
  - `scripts/backdrops/meadow.ts` (sky with clouds, hills, meadow with tree, near grass, sheep atlas);
    `src/backdrop/scenes/meadow.ts` + `meadow/**`: grass wind shader, cloud drift, instanced sheep, fireflies, ghosts,
    night grade, `audioSource()` at the flock.
  - Pure `meadow/flock.ts` + property tests (sheep stay in bounds, flee away from the cursor).
  - Harness: all shots, fps ≥ 20; inspect PNGs.
  - _Requirements: 3.1, 3.2, 3.5, 3.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 7.3, 7.4, 11.1, 12.2, 12.3, 12.6, 12.7_
  - Depends on: 5

- [ ] 17. Meadow soundscape
  - `src/sound/scenes/meadow.ts`: grass breeze + insects (crickets at night), positional sheep bells, bleat / lark / owl.
  - _Requirements: 9.1, 9.2, 9.9_
  - Depends on: 14, 16

- [ ] 18. Open space scene
  - `src/backdrop/scenes/space.ts` + `space/**`: nebula + periodic star layers, planet (once per turn), shooting stars
    (≤ 1 per 8 s), ghosts, pastel day / deep night palettes, `audioSource()` at the planet; at most 2 small textures.
  - Harness: all shots, fps ≥ 20; inspect PNGs.
  - _Requirements: 3.2, 3.5, 3.6, 6.1, 6.2, 6.3, 6.4, 7.4, 11.1, 12.2, 12.3, 12.6, 12.7_
  - Depends on: 5

- [ ] 19. Open space soundscape
  - `src/sound/scenes/space.ts`: slow pad bed, positional planet hum, blips and glass chimes (lower and sparser at night).
  - _Requirements: 9.1, 9.2, 9.9_
  - Depends on: 14, 18

- [ ] 20. Docs
  - This spec, `.kiro/steering/backdrops.md`, `kiro-workflow.md` tables; README section (scene picker, `?scene=`,
    `?sounddebug=1`, `npm run seed:backdrops`, harness and probe commands); storage keys `hg:scene`, `hg:sound`,
    `hg:sound-debug` in `haunted-mode.md`.
  - _Requirements: 1.4, 10.8, 10.9_
  - Depends on: —

- [ ] 21. QA pass
  - Harness for all three scenes; sound probe against `npm run build && npm start`; `e2e/backdrop.spec.ts` (picker
    persistence, `?scene` override, `data-scene` before hydration, no backdrop under `/admin`, gradient fallback without
    WebGL); reduced-motion still picture; draw calls ≤ 12 and texture budget per scene; `npm run lint`, `typecheck`, `test`,
    `build`, `e2e`.
  - _Requirements: 1.4, 1.5, 1.8, 7.1, 10.9, 11.1, 11.4, 12.1, 12.2, 12.7_
  - Depends on: 8, 11, 12, 13, 15, 16, 17, 18, 19
