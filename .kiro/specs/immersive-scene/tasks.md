# Tasks — immersive-scene

Waves (see `.kiro/steering/kiro-workflow.md`): tasks in the same wave touch disjoint files and run in parallel.

- [x] 1. Scene contracts and stubs (Wave A)
  - `src/stores/scene.ts`, `src/lib/motion.ts`, `src/sound/types.ts`; stubs for `EntryGate`, `WebGLBoundary`,
    `RevealImage`, `HallExperience`, `ClotheslineExperience`, `SoundBridge`, `sound`.
  - _Requirements: 3.1, 9.1, 11.2_
  - Depends on: —

- [x] 2. Scene shell: detection, boundary, canvas, colours (Wave C)
  - `detectWebGL.ts`, `WebGLBoundary.tsx` (SSR/detection fallback, error boundary, context loss), `SceneCanvas.tsx`
    (dpr [1, 1.5], visibility pause, demand mode, `data-canvas="on"`), `sceneColors.ts` with theme updates.
  - Tests: fallback without WebGL and on thrown child; `sceneColors` reads tokens.
  - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 12.1, 12.3, 12.4_
  - Depends on: 1

- [x] 3. Preloader and sound gate (Wave C)
  - `entry.ts` reducer + tests, `glyphs.ts` `scramble` + tests, `EntryGate.tsx` (useProgress, 600 ms minimum, 8 s
    timeout, `role="progressbar"`, gate buttons, `hg:entered`, no render under `/admin`).
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - Depends on: 1

- [x] 4. SoundManager with synthesized patches (Wave C)
  - `src/sound/index.ts` facade (no-ops before enable, rate limiter, `hg:muted`), `engine.ts` (buses, master,
    ducking −9 dB, theme crossfade, visibility fade), `patches/*.ts` (music pad, room, wind, line-creak, ui-short,
    ui-long, click, enter, leave, text, logo), `SoundBridge.tsx`.
  - Tests: no `tone` import before `enable()`, mute persistence, duck target, rate limit.
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 9.10, 9.11_
  - Depends on: 1

- [x] 5. Hall layout math (Wave D)
  - `hall/layout.ts`: slots with series gaps, radius for non-overlap, `advanceAngle`, `wrap`, `sectorAt`,
    `stepSeries`, angular `damp`; unit + property tests (non-overlap, wrap & monotonic).
  - _Requirements: 5.2, 5.4, 5.5, 5.6, 6.5_
  - Depends on: 1

- [x] 6. Hall experience (Wave D)
  - `HallExperience.tsx`: cylindrical room, arched niches, paintings with shared geometry, placards, fog; wheel/drag
    walk; look closer → open; Escape/empty click/scroll to leave; series overlay with `ENTER THE COLLECTION →`;
    prev/next + arrow keys; hidden keyboard buttons; hints; `<HauntedScene location="hall" />`; sound + duck calls.
  - _Requirements: 5.1, 5.3, 5.4, 5.7, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 12.2, 12.6_
  - Depends on: 2, 4, 5

- [x] 7. Reveal shader, timeline and lattice (Wave E)
  - `timeline.ts` (`revealStages`) + property tests, `useRevealTimeline.ts`, `RevealMaterial.ts`, `Lattice.tsx`
    (instanced lines, digit-atlas labels), bloom only during reveal, camera push in the hall, `RevealImage.tsx` DOM variant;
    reduced-motion crossfade.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 12.5, 12.7_
  - Depends on: 2, 6

- [x] 8. Clothesline physics (Wave E)
  - `clothesline/physics.ts`: catenary solver, damped spring with fixed substeps and clamp, inertia, `nearestIndex`;
    unit + property tests (endpoints & sag, bounded & settles, inertia non-increasing).
  - _Requirements: 7.1, 7.3, 7.4_
  - Depends on: 1

- [x] 9. Clothesline experience (Wave E)
  - `ClotheslineExperience.tsx`: rope, clips, tilted prints, sway, drag with inertia, tap to open (< 6px), SWAY slider,
    `<Counter>`, hint, arrow keys, `line-creak` layer, `<HauntedScene location="clothesline" />`, reduced motion.
  - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7_
  - Depends on: 2, 4, 8

- [x] 10. Page transitions (Wave E)
  - `src/app/(site)/template.tsx` fade-in + View Transitions where supported; scenes start from the reveal pose.
  - _Requirements: 10.1, 10.2, 10.3_
  - Depends on: 6, 9

- [x] 11. Reduced-motion pass (Wave G)
  - Verify every item in 11.1 across preloader, reveal, hall, clothesline; runtime change without reload.
  - _Requirements: 1.6, 4.6, 6.7, 8.7, 11.1, 11.2_
  - Depends on: 7, 9

- [x] 12. Performance pass (Wave G)
  - 512px textures with mipmaps, disposal on unmount, draw-call count < 60 in the hall, demand frameloop when idle,
    bundle check for `/` (< 200 KB gzipped excluding the lazy 3D chunk).
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_
  - Depends on: 7, 9

- [x] 13. E2E coverage for immersive-scene (Wave G)
  - `e2e/entry.spec.ts`, `e2e/hall.spec.ts`, `e2e/clothesline.spec.ts`, `e2e/fallback.spec.ts`,
    `e2e/reduced-motion.spec.ts`.
  - _Requirements: 2.3, 2.5, 3.4, 6.2, 6.5, 8.3, 11.1_
  - Depends on: 11, 12
